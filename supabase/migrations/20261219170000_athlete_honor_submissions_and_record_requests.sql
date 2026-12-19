-- Athlete-owned honor submissions and audited correction requests.
-- Official honors/results remain in their existing canonical tables.
BEGIN;

-- Athletes may read their own private birth date; encrypted contact and national-id
-- columns remain encrypted and are only returned by explicitly selected columns.
CREATE POLICY sports_member_private_select_self
  ON public.sports_member_private FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships tm
      ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
    WHERE a.tenant_id = sports_member_private.tenant_id
      AND a.member_id = sports_member_private.member_id
      AND a.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role = 'member'
  ));

ALTER TABLE public.sports_honors
  ADD COLUMN IF NOT EXISTS submission_status text NOT NULL DEFAULT 'approved'
    CHECK (submission_status IN ('pending','approved','rejected','needs_info')),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000);

-- A minor athlete may submit a private pending record before guardian consent;
-- the record cannot be published until guardian consent is confirmed.
ALTER TABLE public.sports_honors DROP CONSTRAINT IF EXISTS sports_honors_check1;
ALTER TABLE public.sports_honors
  ADD CONSTRAINT sports_honors_guardian_publication_check
  CHECK (NOT minor_subject OR guardian_consent_confirmed OR NOT is_public);

-- Evidence for athlete submissions is stored under tenant/member/file, while
-- legacy manager files retain their original tenant/file and hall-of-fame paths.
ALTER TABLE public.sports_honors DROP CONSTRAINT IF EXISTS sports_honors_document_path_check;
ALTER TABLE public.sports_honors
  ADD CONSTRAINT sports_honors_document_path_check
  CHECK (document_path IS NULL OR document_path ~ (
    '^' || tenant_id::text || '/(' ||
    '[A-Za-z0-9-]+[.](pdf|jpg|png)|' ||
    'hall-of-fame/[A-Za-z0-9-]+[.](pdf|jpg|png)|' ||
    '[A-Za-z0-9-]+/[A-Za-z0-9-]+[.](pdf|jpg|png|webp))$'
  ));
CREATE INDEX IF NOT EXISTS sports_honors_member_submission_idx
  ON public.sports_honors(tenant_id, member_id, submission_status, created_at DESC)
  WHERE member_id IS NOT NULL;

CREATE POLICY sports_honors_member_select_own
  ON public.sports_honors FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships tm
      ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
    WHERE a.tenant_id = sports_honors.tenant_id
      AND a.member_id = sports_honors.member_id
      AND a.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role = 'member'
  ));

CREATE POLICY sports_honors_member_insert_pending
  ON public.sports_honors FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid()) AND member_id IS NOT NULL
    AND subject_kind = 'person' AND submission_status = 'pending'
    AND is_public = false AND published_at IS NULL AND published_by IS NULL
    AND consent_status = 'pending' AND guardian_consent_confirmed = false
    AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
    AND recipient_display IS NULL AND image_path IS NULL
    AND (document_path IS NULL OR document_path LIKE tenant_id::text || '/' || member_id::text || '/%')
    AND subject_name = (SELECT sm.full_name FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND sport_type IS NOT DISTINCT FROM (SELECT sm.sport_type FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND minor_subject = coalesce((SELECT date_part('year', age(current_date, mp.birth_date)) < 18
      FROM public.sports_member_private mp
      WHERE mp.tenant_id = sports_honors.tenant_id AND mp.member_id = sports_honors.member_id), true)
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

CREATE POLICY sports_honors_member_update_own_pending
  ON public.sports_honors FOR UPDATE TO authenticated
  USING (
    created_by = (SELECT auth.uid()) AND submission_status = 'pending' AND is_public = false
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  )
  WITH CHECK (
    created_by = (SELECT auth.uid()) AND submission_status = 'pending'
    AND is_public = false AND published_at IS NULL AND published_by IS NULL
    AND consent_status = 'pending' AND guardian_consent_confirmed = false
    AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
    AND recipient_display IS NULL AND image_path IS NULL
    AND (document_path IS NULL OR document_path LIKE tenant_id::text || '/' || member_id::text || '/%')
    AND subject_name = (SELECT sm.full_name FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND sport_type IS NOT DISTINCT FROM (SELECT sm.sport_type FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND minor_subject = coalesce((SELECT date_part('year', age(current_date, mp.birth_date)) < 18
      FROM public.sports_member_private mp
      WHERE mp.tenant_id = sports_honors.tenant_id AND mp.member_id = sports_honors.member_id), true)
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

CREATE TABLE IF NOT EXISTS public.sports_honor_review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  honor_id uuid NOT NULL REFERENCES public.sports_honors(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('pending','approved','rejected','needs_info')),
  to_status text NOT NULL CHECK (to_status IN ('pending','approved','rejected','needs_info')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_honor_review_decisions_honor_idx
  ON public.sports_honor_review_decisions(tenant_id, honor_id, created_at DESC);
ALTER TABLE public.sports_honor_review_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_honor_review_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_honor_review_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_honor_review_decisions TO authenticated;
CREATE POLICY sports_honor_review_decisions_manager_read
  ON public.sports_honor_review_decisions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_honor_review_decisions.tenant_id
      AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));

CREATE OR REPLACE FUNCTION public.audit_sports_honor_submission_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $honor_review_audit$
BEGIN
  IF NEW.submission_status IS DISTINCT FROM OLD.submission_status THEN
    IF auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = OLD.tenant_id AND tm.user_id = auth.uid()
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    ) THEN
      RAISE EXCEPTION 'only an active tenant manager may review a submission' USING ERRCODE='42501';
    END IF;
    NEW.reviewed_by := auth.uid();
    NEW.reviewed_at := now();
    INSERT INTO public.sports_honor_review_decisions
      (tenant_id,honor_id,actor_id,from_status,to_status,note)
    VALUES (OLD.tenant_id,OLD.id,auth.uid(),OLD.submission_status,NEW.submission_status,NEW.review_note);
  END IF;
  RETURN NEW;
END;
$honor_review_audit$;
REVOKE ALL ON FUNCTION public.audit_sports_honor_submission_status() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sports_honors_submission_review_audit ON public.sports_honors;
CREATE TRIGGER sports_honors_submission_review_audit
  BEFORE UPDATE OF submission_status ON public.sports_honors
  FOR EACH ROW EXECUTE FUNCTION public.audit_sports_honor_submission_status();

CREATE OR REPLACE FUNCTION public.enforce_sports_honor_publication_gate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $honor_publication_gate$
BEGIN
  IF NEW.is_public THEN
    IF NEW.submission_status <> 'approved' THEN
      RAISE EXCEPTION 'honor submission must be approved before publication' USING ERRCODE='23514';
    END IF;
    IF NEW.consent_status = 'revoked'
       OR (NEW.subject_kind <> 'team'
         AND (NEW.subject_name IS NOT NULL OR NEW.recipient_display IS NOT NULL)
         AND NEW.consent_status <> 'approved')
       OR (NEW.minor_subject AND NOT NEW.guardian_consent_confirmed) THEN
      RAISE EXCEPTION 'consent and guardian approval are required before publication' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$honor_publication_gate$;
DROP TRIGGER IF EXISTS sports_honors_publication_gate ON public.sports_honors;
CREATE TRIGGER sports_honors_publication_gate
  BEFORE INSERT OR UPDATE OF is_public, submission_status, consent_status, minor_subject, guardian_consent_confirmed
  ON public.sports_honors
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sports_honor_publication_gate();

-- Only approved submissions can enter the public Hall of Fame.
CREATE OR REPLACE FUNCTION public.get_public_sports_honors(p_tenant_slug text)
RETURNS TABLE (
  id uuid, honor_type text, title text, competition_name text, sport_type text,
  achievement_year integer, achievement_level text, description text,
  image_path text, recipient_display text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $public_honors$
  SELECT h.id, h.honor_type, h.title, h.competition_name, h.sport_type,
         h.achievement_year, h.achievement_level, h.description,
         h.image_path,
         CASE WHEN h.subject_kind = 'team' THEN h.team_name ELSE h.recipient_display END
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id = h.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND h.is_public = true AND h.is_archived = false
    AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
    AND (h.subject_kind = 'team' OR
      ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$public_honors$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $public_honor_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.id = p_honor_id AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$public_honor_guard$;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $public_honor_image_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_path = p_path AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$public_honor_image_guard$;

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $private_honor_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.id=p_honor_id AND t.status='active' AND h.is_public=true
      AND h.is_archived=false AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status='approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$private_honor_guard$;

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $private_honor_image_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_path=p_path AND t.status='active' AND h.is_public=true
      AND h.is_archived=false AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status='approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ) OR EXISTS (
    SELECT 1 FROM public.sports_hall_of_fame h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_url=p_path AND t.status='active' AND h.status='approved'
      AND h.consent_status='approved' AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$private_honor_image_guard$;

CREATE TABLE IF NOT EXISTS public.sports_member_record_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  target_type text NOT NULL CHECK (target_type IN ('profile','honor','result')),
  target_id uuid NOT NULL,
  field_name text NOT NULL,
  requested_value jsonb NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','needs_info')),
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id,tenant_id) REFERENCES public.sports_members(id,tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_record_change_requests_member_idx
  ON public.sports_member_record_change_requests(tenant_id,member_id,created_at DESC);
CREATE INDEX IF NOT EXISTS sports_member_record_change_requests_queue_idx
  ON public.sports_member_record_change_requests(tenant_id,status,created_at DESC);
ALTER TABLE public.sports_member_record_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_record_change_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_record_change_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_member_record_change_requests TO authenticated;
CREATE POLICY sports_member_record_change_requests_select_owner_or_manager
  ON public.sports_member_record_change_requests FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_member_record_change_requests.tenant_id
        AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active' AND tm.role IN ('owner','admin'))
    OR EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=sports_member_record_change_requests.tenant_id
        AND a.member_id=sports_member_record_change_requests.member_id AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member')
  );
CREATE POLICY sports_member_record_change_requests_insert_owner
  ON public.sports_member_record_change_requests FOR INSERT TO authenticated
  WITH CHECK (created_by=(SELECT auth.uid()) AND status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=sports_member_record_change_requests.tenant_id
        AND a.member_id=sports_member_record_change_requests.member_id AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));

CREATE TABLE IF NOT EXISTS public.sports_member_record_change_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.sports_member_record_change_requests(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('pending','approved','rejected','needs_info')),
  to_status text NOT NULL CHECK (to_status IN ('approved','rejected','needs_info')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id,tenant_id) REFERENCES public.sports_members(id,tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_record_change_decisions_request_idx
  ON public.sports_member_record_change_decisions(tenant_id,request_id,created_at DESC);
ALTER TABLE public.sports_member_record_change_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_record_change_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_record_change_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_member_record_change_decisions TO authenticated;
CREATE POLICY sports_member_record_change_decisions_manager_read
  ON public.sports_member_record_change_decisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id=sports_member_record_change_decisions.tenant_id
      AND tm.user_id=(SELECT auth.uid()) AND tm.status='active' AND tm.role IN ('owner','admin')));

CREATE OR REPLACE FUNCTION public.review_sports_member_record_change_request(
  p_request_id uuid, p_tenant_id uuid, p_decision text, p_note text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $member_record_review$
DECLARE
  v_request public.sports_member_record_change_requests%ROWTYPE;
  v_value jsonb;
  v_text text;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approved','rejected','needs_info') THEN
    RAISE EXCEPTION 'invalid record correction decision' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;
  SELECT r.* INTO v_request FROM public.sports_member_record_change_requests r
  WHERE r.id=p_request_id AND r.tenant_id=p_tenant_id
    AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id=r.tenant_id AND tm.user_id=auth.uid()
        AND tm.status='active' AND tm.role IN ('owner','admin'))
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found or access denied' USING ERRCODE='P0002'; END IF;
  IF v_request.status NOT IN ('pending','needs_info') THEN
    RAISE EXCEPTION 'request is already finalized' USING ERRCODE='22023';
  END IF;

  IF p_decision='approved' THEN
    v_value := v_request.requested_value->'value';
    v_text := v_value #>> '{}';
    IF v_request.target_type='profile' THEN
      IF v_request.target_id <> v_request.member_id THEN RAISE EXCEPTION 'invalid profile target' USING ERRCODE='22023'; END IF;
      IF v_request.field_name='full_name' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 150 THEN
        UPDATE public.sports_members SET full_name=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='sport_type' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET sport_type=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='category' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET category=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSE RAISE EXCEPTION 'invalid profile correction value' USING ERRCODE='22023'; END IF;
    ELSIF v_request.target_type='honor' THEN
      IF v_request.field_name='title' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 200 THEN
        UPDATE public.sports_honors SET title=btrim(v_text),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='competition_name' AND char_length(coalesce(v_text,'')) <= 200 THEN
        UPDATE public.sports_honors SET competition_name=nullif(btrim(v_text),''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_year' AND v_text ~ '^[0-9]{4}$' AND v_text::integer BETWEEN 1900 AND 2200 THEN
        UPDATE public.sports_honors SET achievement_year=v_text::integer,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_level' AND (v_text IS NULL OR v_text IN ('local','provincial','national','international')) THEN
        UPDATE public.sports_honors SET achievement_level=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='medal_type' AND (v_text IS NULL OR v_text IN ('gold','silver','bronze')) THEN
        UPDATE public.sports_honors SET medal_type=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='description' AND char_length(coalesce(v_text,'')) <= 3000 THEN
        UPDATE public.sports_honors SET description=nullif(v_text,''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSE RAISE EXCEPTION 'invalid honor correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'honor target not found' USING ERRCODE='P0002'; END IF;
    ELSIF v_request.target_type='result' THEN
      IF v_request.field_name='rank' AND v_text ~ '^[0-9]{1,3}$' AND v_text::integer BETWEEN 1 AND 999 THEN
        UPDATE public.sports_results SET rank=v_text::integer,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='score' AND v_text ~ '^[0-9]{1,8}(\.[0-9]{1,4})?$' THEN
        UPDATE public.sports_results SET score=v_text::numeric,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='notes' AND char_length(coalesce(v_text,'')) <= 1000 THEN
        UPDATE public.sports_results SET notes=nullif(v_text,''),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSE RAISE EXCEPTION 'invalid result correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'result target not found or not active' USING ERRCODE='P0002'; END IF;
    END IF;
  END IF;

  UPDATE public.sports_member_record_change_requests
  SET status=p_decision,review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  WHERE id=p_request_id AND tenant_id=p_tenant_id;
  INSERT INTO public.sports_member_record_change_decisions
    (tenant_id,request_id,member_id,actor_id,from_status,to_status,note)
  VALUES (p_tenant_id,p_request_id,v_request.member_id,auth.uid(),v_request.status,p_decision,v_note);
  RETURN jsonb_build_object('request_id',p_request_id,'status',p_decision,'applied',p_decision='approved');
END;
$member_record_review$;
REVOKE ALL ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) TO authenticated;

-- Evidence files use the existing private sports-honors bucket, scoped to the
-- linked athlete's tenant/member folder. Managers retain their existing policies.
CREATE POLICY sports_honors_media_member_select
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='sports-honors'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));
CREATE POLICY sports_honors_media_member_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='sports-honors'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));
CREATE POLICY sports_honors_media_member_delete_orphan
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='sports-honors'
    AND NOT EXISTS (SELECT 1 FROM public.sports_honors h
      WHERE h.document_path=objects.name OR h.image_path=objects.name)
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));

COMMIT;

  ));
CREATE INDEX IF NOT EXISTS sports_honors_member_submission_idx
  ON public.sports_honors(tenant_id, member_id, submission_status, created_at DESC)
  WHERE member_id IS NOT NULL;

CREATE POLICY sports_honors_member_select_own
  ON public.sports_honors FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships tm
      ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
    WHERE a.tenant_id = sports_honors.tenant_id
      AND a.member_id = sports_honors.member_id
      AND a.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role = 'member'
  ));

CREATE POLICY sports_honors_member_insert_pending
  ON public.sports_honors FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid()) AND member_id IS NOT NULL
    AND subject_kind = 'person' AND submission_status = 'pending'
    AND is_public = false AND published_at IS NULL AND published_by IS NULL
    AND consent_status = 'pending' AND guardian_consent_confirmed = false
    AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
    AND recipient_display IS NULL AND image_path IS NULL
    AND (document_path IS NULL OR document_path LIKE tenant_id::text || '/' || member_id::text || '/%')
    AND subject_name = (SELECT sm.full_name FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND sport_type IS NOT DISTINCT FROM (SELECT sm.sport_type FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND minor_subject = coalesce((SELECT date_part('year', age(current_date, mp.birth_date)) < 18
      FROM public.sports_member_private mp
      WHERE mp.tenant_id = sports_honors.tenant_id AND mp.member_id = sports_honors.member_id), true)
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

CREATE POLICY sports_honors_member_update_own_pending
  ON public.sports_honors FOR UPDATE TO authenticated
  USING (
    created_by = (SELECT auth.uid()) AND submission_status = 'pending' AND is_public = false
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  )
  WITH CHECK (
    created_by = (SELECT auth.uid()) AND submission_status = 'pending'
    AND is_public = false AND published_at IS NULL AND published_by IS NULL
    AND consent_status = 'pending' AND guardian_consent_confirmed = false
    AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
    AND recipient_display IS NULL AND image_path IS NULL
    AND (document_path IS NULL OR document_path LIKE tenant_id::text || '/' || member_id::text || '/%')
    AND subject_name = (SELECT sm.full_name FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND sport_type IS NOT DISTINCT FROM (SELECT sm.sport_type FROM public.sports_members sm
      WHERE sm.id = sports_honors.member_id AND sm.tenant_id = sports_honors.tenant_id)
    AND minor_subject = coalesce((SELECT date_part('year', age(current_date, mp.birth_date)) < 18
      FROM public.sports_member_private mp
      WHERE mp.tenant_id = sports_honors.tenant_id AND mp.member_id = sports_honors.member_id), true)
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_honors.tenant_id
        AND a.member_id = sports_honors.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

CREATE TABLE IF NOT EXISTS public.sports_honor_review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  honor_id uuid NOT NULL REFERENCES public.sports_honors(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('pending','approved','rejected','needs_info')),
  to_status text NOT NULL CHECK (to_status IN ('pending','approved','rejected','needs_info')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_honor_review_decisions_honor_idx
  ON public.sports_honor_review_decisions(tenant_id, honor_id, created_at DESC);
ALTER TABLE public.sports_honor_review_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_honor_review_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_honor_review_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_honor_review_decisions TO authenticated;
CREATE POLICY sports_honor_review_decisions_manager_read
  ON public.sports_honor_review_decisions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_honor_review_decisions.tenant_id
      AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));

CREATE OR REPLACE FUNCTION public.audit_sports_honor_submission_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $honor_review_audit$
BEGIN
  IF NEW.submission_status IS DISTINCT FROM OLD.submission_status THEN
    IF auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = OLD.tenant_id AND tm.user_id = auth.uid()
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    ) THEN
      RAISE EXCEPTION 'only an active tenant manager may review a submission' USING ERRCODE='42501';
    END IF;
    NEW.reviewed_by := auth.uid();
    NEW.reviewed_at := now();
    INSERT INTO public.sports_honor_review_decisions
      (tenant_id,honor_id,actor_id,from_status,to_status,note)
    VALUES (OLD.tenant_id,OLD.id,auth.uid(),OLD.submission_status,NEW.submission_status,NEW.review_note);
  END IF;
  RETURN NEW;
END;
$honor_review_audit$;
DROP TRIGGER IF EXISTS sports_honors_submission_review_audit ON public.sports_honors;
CREATE TRIGGER sports_honors_submission_review_audit
  BEFORE UPDATE OF submission_status ON public.sports_honors
  FOR EACH ROW EXECUTE FUNCTION public.audit_sports_honor_submission_status();

CREATE OR REPLACE FUNCTION public.enforce_sports_honor_publication_gate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $honor_publication_gate$
BEGIN
  IF NEW.is_public THEN
    IF NEW.submission_status <> 'approved' THEN
      RAISE EXCEPTION 'honor submission must be approved before publication' USING ERRCODE='23514';
    END IF;
    IF NEW.consent_status = 'revoked'
       OR (NEW.subject_kind <> 'team'
         AND (NEW.subject_name IS NOT NULL OR NEW.recipient_display IS NOT NULL)
         AND NEW.consent_status <> 'approved')
       OR (NEW.minor_subject AND NOT NEW.guardian_consent_confirmed) THEN
      RAISE EXCEPTION 'consent and guardian approval are required before publication' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$honor_publication_gate$;
DROP TRIGGER IF EXISTS sports_honors_publication_gate ON public.sports_honors;
CREATE TRIGGER sports_honors_publication_gate
  BEFORE INSERT OR UPDATE OF is_public, submission_status, consent_status, minor_subject, guardian_consent_confirmed
  ON public.sports_honors
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sports_honor_publication_gate();

-- Only approved submissions can enter the public Hall of Fame.
CREATE OR REPLACE FUNCTION public.get_public_sports_honors(p_tenant_slug text)
RETURNS TABLE (
  id uuid, honor_type text, title text, competition_name text, sport_type text,
  achievement_year integer, achievement_level text, description text,
  image_path text, recipient_display text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $public_honors$
  SELECT h.id, h.honor_type, h.title, h.competition_name, h.sport_type,
         h.achievement_year, h.achievement_level, h.description,
         h.image_path,
         CASE WHEN h.subject_kind = 'team' THEN h.team_name ELSE h.recipient_display END
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id = h.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND h.is_public = true AND h.is_archived = false
    AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
    AND (h.subject_kind = 'team' OR
      ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$public_honors$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $public_honor_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.id = p_honor_id AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$public_honor_guard$;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $public_honor_image_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_path = p_path AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.submission_status = 'approved' AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$public_honor_image_guard$;

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $private_honor_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.id=p_honor_id AND t.status='active' AND h.is_public=true
      AND h.is_archived=false AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status='approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$private_honor_guard$;

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $private_honor_image_guard$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_path=p_path AND t.status='active' AND h.is_public=true
      AND h.is_archived=false AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status='approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ) OR EXISTS (
    SELECT 1 FROM public.sports_hall_of_fame h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_url=p_path AND t.status='active' AND h.status='approved'
      AND h.consent_status='approved' AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$private_honor_image_guard$;

CREATE TABLE IF NOT EXISTS public.sports_member_record_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  target_type text NOT NULL CHECK (target_type IN ('profile','honor','result')),
  target_id uuid NOT NULL,
  field_name text NOT NULL,
  requested_value jsonb NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','needs_info')),
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id,tenant_id) REFERENCES public.sports_members(id,tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_record_change_requests_member_idx
  ON public.sports_member_record_change_requests(tenant_id,member_id,created_at DESC);
CREATE INDEX IF NOT EXISTS sports_member_record_change_requests_queue_idx
  ON public.sports_member_record_change_requests(tenant_id,status,created_at DESC);
ALTER TABLE public.sports_member_record_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_record_change_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_record_change_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_member_record_change_requests TO authenticated;
CREATE POLICY sports_member_record_change_requests_select_owner_or_manager
  ON public.sports_member_record_change_requests FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_member_record_change_requests.tenant_id
        AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active' AND tm.role IN ('owner','admin'))
    OR EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=sports_member_record_change_requests.tenant_id
        AND a.member_id=sports_member_record_change_requests.member_id AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member')
  );
CREATE POLICY sports_member_record_change_requests_insert_owner
  ON public.sports_member_record_change_requests FOR INSERT TO authenticated
  WITH CHECK (created_by=(SELECT auth.uid()) AND status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=sports_member_record_change_requests.tenant_id
        AND a.member_id=sports_member_record_change_requests.member_id AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));

CREATE TABLE IF NOT EXISTS public.sports_member_record_change_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.sports_member_record_change_requests(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('pending','approved','rejected','needs_info')),
  to_status text NOT NULL CHECK (to_status IN ('approved','rejected','needs_info')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id,tenant_id) REFERENCES public.sports_members(id,tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_record_change_decisions_request_idx
  ON public.sports_member_record_change_decisions(tenant_id,request_id,created_at DESC);
ALTER TABLE public.sports_member_record_change_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_record_change_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_record_change_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_member_record_change_decisions TO authenticated;
CREATE POLICY sports_member_record_change_decisions_manager_read
  ON public.sports_member_record_change_decisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id=sports_member_record_change_decisions.tenant_id
      AND tm.user_id=(SELECT auth.uid()) AND tm.status='active' AND tm.role IN ('owner','admin')));

CREATE OR REPLACE FUNCTION public.review_sports_member_record_change_request(
  p_request_id uuid, p_tenant_id uuid, p_decision text, p_note text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $member_record_review$
DECLARE
  v_request public.sports_member_record_change_requests%ROWTYPE;
  v_value jsonb;
  v_text text;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approved','rejected','needs_info') THEN
    RAISE EXCEPTION 'invalid record correction decision' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;
  SELECT r.* INTO v_request FROM public.sports_member_record_change_requests r
  WHERE r.id=p_request_id AND r.tenant_id=p_tenant_id
    AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id=r.tenant_id AND tm.user_id=auth.uid()
        AND tm.status='active' AND tm.role IN ('owner','admin'))
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found or access denied' USING ERRCODE='P0002'; END IF;
  IF v_request.status NOT IN ('pending','needs_info') THEN
    RAISE EXCEPTION 'request is already finalized' USING ERRCODE='22023';
  END IF;

  IF p_decision='approved' THEN
    v_value := v_request.requested_value->'value';
    v_text := v_value #>> '{}';
    IF v_request.target_type='profile' THEN
      IF v_request.target_id <> v_request.member_id THEN RAISE EXCEPTION 'invalid profile target' USING ERRCODE='22023'; END IF;
      IF v_request.field_name='full_name' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 150 THEN
        UPDATE public.sports_members SET full_name=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='sport_type' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET sport_type=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='category' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET category=btrim(v_text) WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSE RAISE EXCEPTION 'invalid profile correction value' USING ERRCODE='22023'; END IF;
    ELSIF v_request.target_type='honor' THEN
      IF v_request.field_name='title' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 200 THEN
        UPDATE public.sports_honors SET title=btrim(v_text),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='competition_name' AND char_length(coalesce(v_text,'')) <= 200 THEN
        UPDATE public.sports_honors SET competition_name=nullif(btrim(v_text),''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_year' AND v_text ~ '^[0-9]{4}$' AND v_text::integer BETWEEN 1900 AND 2200 THEN
        UPDATE public.sports_honors SET achievement_year=v_text::integer,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_level' AND (v_text IS NULL OR v_text IN ('local','provincial','national','international')) THEN
        UPDATE public.sports_honors SET achievement_level=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='medal_type' AND (v_text IS NULL OR v_text IN ('gold','silver','bronze')) THEN
        UPDATE public.sports_honors SET medal_type=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='description' AND char_length(coalesce(v_text,'')) <= 3000 THEN
        UPDATE public.sports_honors SET description=nullif(v_text,''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSE RAISE EXCEPTION 'invalid honor correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'honor target not found' USING ERRCODE='P0002'; END IF;
    ELSIF v_request.target_type='result' THEN
      IF v_request.field_name='rank' AND v_text ~ '^[0-9]{1,3}$' AND v_text::integer BETWEEN 1 AND 999 THEN
        UPDATE public.sports_results SET rank=v_text::integer,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='score' AND v_text ~ '^[0-9]{1,8}(\.[0-9]{1,4})?$' THEN
        UPDATE public.sports_results SET score=v_text::numeric,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='notes' AND char_length(coalesce(v_text,'')) <= 1000 THEN
        UPDATE public.sports_results SET notes=nullif(v_text,''),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSE RAISE EXCEPTION 'invalid result correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'result target not found or not active' USING ERRCODE='P0002'; END IF;
    END IF;
  END IF;

  UPDATE public.sports_member_record_change_requests
  SET status=p_decision,review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  WHERE id=p_request_id AND tenant_id=p_tenant_id;
  INSERT INTO public.sports_member_record_change_decisions
    (tenant_id,request_id,member_id,actor_id,from_status,to_status,note)
  VALUES (p_tenant_id,p_request_id,v_request.member_id,auth.uid(),v_request.status,p_decision,v_note);
  RETURN jsonb_build_object('request_id',p_request_id,'status',p_decision,'applied',p_decision='approved');
END;
$member_record_review$;
REVOKE ALL ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) TO authenticated;

-- Evidence files use the existing private sports-honors bucket, scoped to the
-- linked athlete's tenant/member folder. Managers retain their existing policies.
CREATE POLICY sports_honors_media_member_select
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='sports-honors'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));
CREATE POLICY sports_honors_media_member_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='sports-honors'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));
CREATE POLICY sports_honors_media_member_delete_orphan
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='sports-honors'
    AND NOT EXISTS (SELECT 1 FROM public.sports_honors h
      WHERE h.document_path=objects.name OR h.image_path=objects.name)
    AND EXISTS (SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm ON tm.tenant_id=a.tenant_id AND tm.user_id=a.user_id
      WHERE a.tenant_id=((storage.foldername(name))[1])::uuid
        AND a.member_id=((storage.foldername(name))[2])::uuid AND a.user_id=(SELECT auth.uid())
        AND tm.status='active' AND tm.role='member'));

COMMIT;
