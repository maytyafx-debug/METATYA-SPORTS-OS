-- Unify athlete identity links across competition registrations, results,
-- honors, coaches and referees. Additive migration: no existing records are deleted.
BEGIN;

-- Composite keys let every relationship enforce tenant ownership in the database.
CREATE UNIQUE INDEX IF NOT EXISTS sports_members_id_tenant_uidx
  ON public.sports_members (id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS sports_events_id_tenant_uidx
  ON public.sports_events (id, tenant_id);

-- Coach/referee records may be linked to an existing athlete/member identity.
-- NULL remains valid for legacy personnel records not yet matched to a member.
ALTER TABLE public.sports_coaches
  ADD COLUMN IF NOT EXISTS member_id uuid;
ALTER TABLE public.sports_referees
  ADD COLUMN IF NOT EXISTS member_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_coaches_member_tenant_fk') THEN
    ALTER TABLE public.sports_coaches
      ADD CONSTRAINT sports_coaches_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_referees_member_tenant_fk') THEN
    ALTER TABLE public.sports_referees
      ADD CONSTRAINT sports_referees_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_results_member_tenant_fk') THEN
    ALTER TABLE public.sports_results
      ADD CONSTRAINT sports_results_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_honors_member_tenant_fk') THEN
    ALTER TABLE public.sports_honors
      ADD CONSTRAINT sports_honors_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS sports_coaches_member_tenant_idx
  ON public.sports_coaches (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_referees_member_tenant_idx
  ON public.sports_referees (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_results_member_tenant_idx
  ON public.sports_results (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_honors_member_tenant_idx
  ON public.sports_honors (tenant_id, member_id) WHERE member_id IS NOT NULL;

-- A competition roster is a first-class relation to the canonical member record.
CREATE TABLE IF NOT EXISTS public.sports_event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  event_id uuid NOT NULL,
  member_id uuid NOT NULL,
  registration_status text NOT NULL DEFAULT 'pending'
    CHECK (registration_status IN ('pending','approved','rejected','withdrawn')),
  registration_note text,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_event_registrations_event_tenant_fk
    FOREIGN KEY (event_id, tenant_id)
    REFERENCES public.sports_events (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_event_registrations_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_event_registrations_unique_member
    UNIQUE (tenant_id, event_id, member_id),
  CONSTRAINT sports_event_registrations_note_length
    CHECK (registration_note IS NULL OR char_length(registration_note) <= 1000)
);

CREATE INDEX IF NOT EXISTS sports_event_registrations_event_status_idx
  ON public.sports_event_registrations (tenant_id, event_id, registration_status, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_event_registrations_member_idx
  ON public.sports_event_registrations (tenant_id, member_id, created_at DESC);

ALTER TABLE public.sports_event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_event_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_event_registrations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.sports_event_registrations TO authenticated, service_role;

DROP POLICY IF EXISTS sports_event_registrations_manager_all
  ON public.sports_event_registrations;
CREATE POLICY sports_event_registrations_manager_all
  ON public.sports_event_registrations FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_event_registrations.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_event_registrations.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ));

COMMIT;
