-- Event registration workflow: tenant-scoped, member-linked, capacity-safe.
-- Additive only. Never run against live until isolated replay and owner approval pass.
BEGIN;

ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS registration_open boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS registration_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS max_participants integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sports_events_max_participants_check'
      AND conrelid = 'public.sports_events'::regclass
  ) THEN
    ALTER TABLE public.sports_events
      ADD CONSTRAINT sports_events_max_participants_check
      CHECK (max_participants IS NULL OR max_participants > 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.sports_event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  member_id uuid NOT NULL,
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','approved','rejected','withdrawn')),
  applicant_note text CHECK (applicant_note IS NULL OR length(applicant_note) <= 1000),
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_event_registrations_event_fk
    FOREIGN KEY (event_id, tenant_id)
    REFERENCES public.sports_events(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT sports_event_registrations_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE CASCADE,
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS public.sports_event_registration_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  registration_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('submitted','approved','rejected','withdrawn')),
  to_status text NOT NULL CHECK (to_status IN ('approved','rejected','withdrawn')),
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_event_registration_audit_registration_fk
    FOREIGN KEY (registration_id, tenant_id)
    REFERENCES public.sports_event_registrations(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_event_registration_audit_history_idx
  ON public.sports_event_registration_audit(tenant_id, registration_id, created_at DESC);

ALTER TABLE public.sports_event_registration_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_event_registration_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_event_registration_audit_service_read
  ON public.sports_event_registration_audit;
CREATE POLICY sports_event_registration_audit_service_read
  ON public.sports_event_registration_audit
  FOR SELECT TO service_role USING (true);
REVOKE ALL ON public.sports_event_registration_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_event_registration_audit TO service_role;

CREATE UNIQUE INDEX IF NOT EXISTS sports_event_registrations_active_member_unique
  ON public.sports_event_registrations(event_id, member_id)
  WHERE status <> 'withdrawn';
CREATE INDEX IF NOT EXISTS sports_event_registrations_tenant_event_status_idx
  ON public.sports_event_registrations(tenant_id, event_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_event_registrations_member_history_idx
  ON public.sports_event_registrations(tenant_id, member_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.enforce_sports_event_registration_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.sports_events%ROWTYPE;
  v_count integer;
  v_needs_capacity_check boolean := false;
BEGIN
  SELECT * INTO v_event
  FROM public.sports_events
  WHERE id = NEW.event_id AND tenant_id = NEW.tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'event not found for tenant' USING ERRCODE = '23503';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'submitted' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.decision_note IS NOT NULL THEN
      RAISE EXCEPTION 'new event registrations must start in submitted state' USING ERRCODE = '23514';
    END IF;
    IF NOT v_event.is_public OR v_event.status <> 'scheduled' OR NOT v_event.registration_open THEN
      RAISE EXCEPTION 'event registration is not open' USING ERRCODE = '23514';
    END IF;
    IF v_event.event_date <= now() THEN
      RAISE EXCEPTION 'event registration has closed' USING ERRCODE = '23514';
    END IF;
    IF v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline <= now() THEN
      RAISE EXCEPTION 'event registration deadline has passed' USING ERRCODE = '23514';
    END IF;
    v_needs_capacity_check := true;
  ELSE
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.event_id IS DISTINCT FROM OLD.event_id
       OR NEW.member_id IS DISTINCT FROM OLD.member_id
       OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.applicant_note IS DISTINCT FROM OLD.applicant_note THEN
      RAISE EXCEPTION 'event registration identity and applicant data are immutable' USING ERRCODE = '23514';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status <> 'submitted' OR NEW.status NOT IN ('approved','rejected','withdrawn') THEN
        RAISE EXCEPTION 'invalid event registration status transition' USING ERRCODE = '23514';
      END IF;
      IF NEW.status IN ('approved','rejected') AND NEW.reviewed_by IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'reviewer must be the authenticated decision maker' USING ERRCODE = '23514';
      END IF;
      IF NEW.status = 'withdrawn' AND
         (NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.decision_note IS NOT NULL) THEN
        RAISE EXCEPTION 'withdrawal cannot contain administrative review data' USING ERRCODE = '23514';
      END IF;
      IF NEW.status IN ('approved','rejected') THEN
        NEW.reviewed_at := now();
      END IF;
      v_needs_capacity_check := NEW.status IN ('submitted','approved');
    ELSE
      IF NEW.decision_note IS DISTINCT FROM OLD.decision_note
         OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
         OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
        RAISE EXCEPTION 'review metadata can only change with a status decision' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF v_needs_capacity_check THEN
    SELECT count(*) INTO v_count
    FROM public.sports_event_registrations r
    WHERE r.event_id = NEW.event_id
      AND r.tenant_id = NEW.tenant_id
      AND r.status IN ('submitted','approved')
      AND r.id <> NEW.id;

    IF v_event.max_participants IS NOT NULL AND v_count >= v_event.max_participants THEN
      RAISE EXCEPTION 'event capacity has been reached' USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sports_event_registration_capacity_guard
  ON public.sports_event_registrations;
CREATE TRIGGER sports_event_registration_capacity_guard
BEFORE INSERT OR UPDATE
ON public.sports_event_registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_sports_event_registration_capacity();

ALTER TABLE public.sports_event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_event_registrations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_event_registrations_select_self_or_official
  ON public.sports_event_registrations;
CREATE POLICY sports_event_registrations_select_self_or_official
ON public.sports_event_registrations
FOR SELECT TO authenticated
USING (
  submitted_by = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_registrations.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner','admin','referee')
  )
);

DROP POLICY IF EXISTS sports_event_registrations_insert_linked_member
  ON public.sports_event_registrations;
CREATE POLICY sports_event_registrations_insert_linked_member
ON public.sports_event_registrations
FOR INSERT TO authenticated
WITH CHECK (
  submitted_by = (SELECT auth.uid())
  AND status = 'submitted'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    JOIN public.sports_members m
      ON m.id = a.member_id AND m.tenant_id = a.tenant_id
    JOIN public.sports_tenant_memberships tm
      ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
    WHERE a.tenant_id = sports_event_registrations.tenant_id
      AND a.member_id = sports_event_registrations.member_id
      AND a.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND tm.status = 'active'
      AND tm.role = 'member'
  )
);

DROP POLICY IF EXISTS sports_event_registrations_review_admin
  ON public.sports_event_registrations;
CREATE POLICY sports_event_registrations_review_admin
ON public.sports_event_registrations
FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_event_registrations.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_event_registrations.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_event_registrations_withdraw_self
  ON public.sports_event_registrations;
CREATE POLICY sports_event_registrations_withdraw_self
ON public.sports_event_registrations
FOR UPDATE TO authenticated
USING (
  submitted_by = (SELECT auth.uid())
  AND status = 'submitted'
)
WITH CHECK (
  submitted_by = (SELECT auth.uid())
  AND status = 'withdrawn'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
);

CREATE OR REPLACE FUNCTION public.audit_sports_event_registration_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $audit_registration_status$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authenticated actor required for registration status changes' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.sports_event_registration_audit(
    tenant_id, registration_id, actor_id, from_status, to_status, decision_note
  ) VALUES (
    NEW.tenant_id, NEW.id, v_actor, OLD.status, NEW.status, NEW.decision_note
  );
  RETURN NEW;
END;
$audit_registration_status$;

DROP TRIGGER IF EXISTS sports_event_registration_status_audit
  ON public.sports_event_registrations;
CREATE TRIGGER sports_event_registration_status_audit
AFTER UPDATE OF status ON public.sports_event_registrations
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.audit_sports_event_registration_status();

REVOKE ALL ON FUNCTION public.audit_sports_event_registration_status() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.enforce_sports_event_registration_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.sports_event_registrations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_event_registrations TO authenticated;


CREATE OR REPLACE FUNCTION public.get_public_sports_registration_events(p_tenant_slug text)
RETURNS TABLE (
  event_id uuid,
  title text,
  sport_type text,
  event_date timestamptz,
  location text,
  registration_deadline timestamptz,
  max_participants integer,
  active_registrations bigint,
  capacity_available boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $public_registration_events$
  SELECT
    e.id,
    e.title,
    e.sport_type,
    e.event_date,
    e.location,
    e.registration_deadline,
    e.max_participants,
    count(r.id) FILTER (WHERE r.status IN ('submitted','approved')) AS active_registrations,
    (e.max_participants IS NULL OR count(r.id) FILTER (WHERE r.status IN ('submitted','approved')) < e.max_participants) AS capacity_available
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id = e.tenant_id
  LEFT JOIN public.sports_event_registrations r
    ON r.event_id = e.id AND r.tenant_id = e.tenant_id
  WHERE t.slug = p_tenant_slug
    AND t.status = 'active'
    AND e.is_public = true
    AND e.status = 'scheduled'
    AND e.registration_open = true
    AND e.event_date > now()
    AND (e.registration_deadline IS NULL OR e.registration_deadline > now())
  GROUP BY e.id
  ORDER BY e.event_date ASC;
$public_registration_events$;

REVOKE ALL ON FUNCTION public.get_public_sports_registration_events(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_registration_events(text) TO anon, authenticated;

COMMIT;
