-- Unified person identity, role reuse, honor ownership, team honor records, and final membership activation.
-- Additive source migration only. Do not apply to a live database without separate approval.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS identity_review_status text NOT NULL DEFAULT 'not_started'
    CHECK (identity_review_status IN ('not_started','pending','verified','needs_info','rejected')),
  ADD COLUMN IF NOT EXISTS identity_review_note text
    CHECK (identity_review_note IS NULL OR char_length(identity_review_note) <= 1000),
  ADD COLUMN IF NOT EXISTS identity_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS identity_reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS membership_activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS membership_activated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.sports_member_identity_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_review_status text NOT NULL,
  to_review_status text NOT NULL CHECK (to_review_status IN ('not_started','pending','verified','needs_info','rejected')),
  from_member_status text NOT NULL,
  to_member_status text NOT NULL CHECK (to_member_status IN ('inactive','active','suspended')),
  activated boolean NOT NULL DEFAULT false,
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_identity_decisions_member_idx
  ON public.sports_member_identity_decisions(tenant_id, member_id, created_at DESC);
ALTER TABLE public.sports_member_identity_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_identity_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_identity_decisions FROM PUBLIC, anon, authenticated;
CREATE POLICY sports_member_identity_decisions_admin_read
  ON public.sports_member_identity_decisions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_identity_decisions.tenant_id
      AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));
CREATE POLICY sports_member_identity_decisions_admin_insert
  ON public.sports_member_identity_decisions FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = (SELECT auth.uid()) AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_member_identity_decisions.tenant_id
        AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
  );
GRANT SELECT, INSERT ON public.sports_member_identity_decisions TO authenticated;
GRANT SELECT (identity_review_status, identity_review_note, identity_reviewed_at, membership_activated_at)
  ON public.sports_members TO authenticated;
-- New records start inactive. Authenticated users cannot choose or directly mutate
-- membership status; activation and deactivation go through audited SECURITY DEFINER RPCs.
ALTER TABLE public.sports_members ALTER COLUMN status SET DEFAULT 'inactive';
REVOKE INSERT (status), UPDATE (status) ON TABLE public.sports_members FROM PUBLIC, anon, authenticated;

GRANT UPDATE (identity_review_status, identity_review_note, identity_reviewed_at, identity_reviewed_by,
  membership_activated_at, membership_activated_by)
  ON public.sports_members TO authenticated;

CREATE OR REPLACE FUNCTION public.review_sports_member_identity(
  p_member_id uuid,
  p_tenant_id uuid,
  p_review_status text,
  p_note text DEFAULT NULL,
  p_activate boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
  v_activated boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_review_status IS NULL OR p_review_status NOT IN ('pending','verified','needs_info','rejected') THEN
    RAISE EXCEPTION 'invalid identity review status' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id = p_member_id
    AND sm.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sm.tenant_id AND tm.user_id = auth.uid()
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002'; END IF;

  IF coalesce(p_activate,false) AND EXISTS (
    SELECT 1 FROM public.sports_public_inquiries i
    WHERE i.tenant_id = v_member.tenant_id AND i.created_member_id = p_member_id
      AND i.is_minor = true AND i.guardian_consent IS NOT TRUE
  ) THEN
    RAISE EXCEPTION 'guardian consent is required before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND p_review_status <> 'verified' THEN
    RAISE EXCEPTION 'identity must be verified before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND v_member.status = 'active' THEN
    RAISE EXCEPTION 'member is already active' USING ERRCODE='23505';
  END IF;

  UPDATE public.sports_members
  SET identity_review_status = p_review_status,
      identity_review_note = v_note,
      identity_reviewed_at = now(),
      identity_reviewed_by = auth.uid(),
      status = CASE WHEN coalesce(p_activate,false) THEN 'active' ELSE status END,
      membership_activated_at = CASE WHEN coalesce(p_activate,false) THEN now() ELSE membership_activated_at END,
      membership_activated_by = CASE WHEN coalesce(p_activate,false) THEN auth.uid() ELSE membership_activated_by END,
      change_reason = CASE WHEN char_length(coalesce(v_note,'')) >= 5 THEN v_note ELSE 'بررسی هویت و فعال‌سازی عضویت' END
  WHERE id = p_member_id AND tenant_id = v_member.tenant_id;

  v_activated := coalesce(p_activate,false);
  INSERT INTO public.sports_member_identity_decisions
    (tenant_id, member_id, actor_id, from_review_status, to_review_status,
     from_member_status, to_member_status, activated, note)
  VALUES
    (v_member.tenant_id, p_member_id, auth.uid(), v_member.identity_review_status,
     p_review_status, v_member.status,
     CASE WHEN v_activated THEN 'active' ELSE v_member.status END,
     v_activated, v_note);

  RETURN jsonb_build_object(
    'member_id', p_member_id,
    'identity_review_status', p_review_status,
    'status', CASE WHEN v_activated THEN 'active' ELSE v_member.status END,
    'activated', v_activated
  );
END;
$$;
REVOKE ALL ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean) TO authenticated;

-- Status changes other than activation are controlled and recorded as well.
CREATE OR REPLACE FUNCTION public.set_sports_member_status(
  p_member_id uuid,
  p_tenant_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $status_fn$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE='42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('inactive','suspended') THEN
    RAISE EXCEPTION 'status must be inactive or suspended; activation requires identity review' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN
    RAISE EXCEPTION 'status note too long' USING ERRCODE='22023';
  END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id = p_member_id
    AND sm.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sm.tenant_id
        AND tm.user_id = auth.uid()
        AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002';
  END IF;

  IF v_member.status <> p_status THEN
    UPDATE public.sports_members
    SET status = p_status,
        change_reason = CASE WHEN char_length(coalesce(v_note,'')) >= 5 THEN v_note ELSE 'تغییر وضعیت عضویت' END
    WHERE id = p_member_id AND tenant_id = v_member.tenant_id;

    INSERT INTO public.sports_member_identity_decisions
      (tenant_id, member_id, actor_id, from_review_status, to_review_status,
       from_member_status, to_member_status, activated, note)
    VALUES
      (v_member.tenant_id, p_member_id, auth.uid(),
       v_member.identity_review_status, v_member.identity_review_status,
       v_member.status, p_status, false, v_note);
  END IF;

  RETURN jsonb_build_object('member_id', p_member_id, 'status', p_status);
END;
$status_fn$;
REVOKE ALL ON FUNCTION public.set_sports_member_status(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sports_member_status(uuid,uuid,text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.review_sports_public_inquiry(uuid,text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.review_sports_public_inquiry(
  p_inquiry_id uuid,
  p_tenant_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $inquiry_review_fn$
DECLARE
  v_inquiry public.sports_public_inquiries%ROWTYPE;
  v_member_id uuid;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_status IS NULL OR p_status NOT IN ('under_review','needs_info','approved','rejected','closed') THEN
    RAISE EXCEPTION 'invalid inquiry decision or tenant' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;

  SELECT i.* INTO v_inquiry
  FROM public.sports_public_inquiries i
  WHERE i.id = p_inquiry_id AND i.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships manager
      WHERE manager.tenant_id = i.tenant_id AND manager.user_id = auth.uid()
        AND manager.status = 'active' AND manager.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'inquiry not found or access denied' USING ERRCODE='P0002'; END IF;

  IF v_inquiry.status = p_status THEN
    RETURN jsonb_build_object('inquiry_id',v_inquiry.id,'status',v_inquiry.status,
      'member_id',v_inquiry.created_member_id,'idempotent',true);
  END IF;
  IF v_inquiry.status = 'pending' THEN
    IF p_status NOT IN ('under_review','needs_info','approved','rejected','closed') THEN
      RAISE EXCEPTION 'invalid status transition' USING ERRCODE='22023';
    END IF;
  ELSIF v_inquiry.status IN ('under_review','needs_info') THEN
    IF p_status NOT IN ('under_review','needs_info','approved','rejected','closed') THEN
      RAISE EXCEPTION 'invalid status transition' USING ERRCODE='22023';
    END IF;
  ELSIF v_inquiry.status IN ('approved','rejected') THEN
    IF p_status <> 'closed' THEN RAISE EXCEPTION 'terminal inquiry status can only be closed' USING ERRCODE='22023'; END IF;
  ELSE
    RAISE EXCEPTION 'closed inquiry cannot be changed' USING ERRCODE='22023';
  END IF;

  IF p_status = 'approved' AND v_inquiry.created_member_id IS NULL THEN
    INSERT INTO public.sports_members(tenant_id,full_name,sport_type)
    VALUES(v_inquiry.tenant_id,v_inquiry.applicant_name,v_inquiry.sport_type)
    RETURNING id INTO v_member_id;
  ELSE
    v_member_id := v_inquiry.created_member_id;
  END IF;

  UPDATE public.sports_public_inquiries
  SET status=p_status, reviewed_at=now(), reviewed_by=auth.uid(),
      review_note=v_note, created_member_id=coalesce(v_member_id,created_member_id)
  WHERE id=v_inquiry.id AND tenant_id=v_inquiry.tenant_id;

  INSERT INTO public.sports_public_inquiry_decisions
    (tenant_id,inquiry_id,actor_id,from_status,to_status,note,created_member_id)
  VALUES(v_inquiry.tenant_id,v_inquiry.id,auth.uid(),v_inquiry.status,p_status,v_note,v_member_id);

  RETURN jsonb_build_object('inquiry_id',v_inquiry.id,'status',p_status,
    'member_id',v_member_id,'idempotent',false);
END;
$inquiry_review_fn$;
REVOKE ALL ON FUNCTION public.review_sports_public_inquiry(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_public_inquiry(uuid,uuid,text,text) TO authenticated;
-- A single canonical member can own one profile per specialist role; this overload
-- allows attaching a new role to an existing member instead of inserting a duplicate person.
CREATE OR REPLACE FUNCTION public.create_sports_specialist(
  p_tenant_id uuid,
  p_kind text,
  p_full_name text,
  p_phone text,
  p_sport_type text,
  p_profile jsonb,
  p_member_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_member_id uuid;
  v_profile_id uuid;
  v_user_id uuid := (SELECT auth.uid());
  v_member public.sports_members%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_kind NOT IN ('athlete','coach','referee') THEN RAISE EXCEPTION 'Invalid specialist type'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = v_user_id
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;

  IF p_member_id IS NOT NULL THEN
    SELECT * INTO v_member FROM public.sports_members
    WHERE id = p_member_id AND tenant_id = p_tenant_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Member not found in active organization' USING ERRCODE='P0002'; END IF;
    v_member_id := v_member.id;
  ELSE
    IF p_full_name IS NULL OR length(trim(p_full_name)) < 2 OR length(trim(p_full_name)) > 150 THEN
      RAISE EXCEPTION 'Invalid full name' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.sports_members (tenant_id, full_name, phone, sport_type)
    VALUES (p_tenant_id, trim(p_full_name), nullif(trim(p_phone), ''), nullif(trim(p_sport_type), ''))
    RETURNING id INTO v_member_id;
  END IF;

  IF p_kind = 'athlete' THEN
    INSERT INTO public.sports_athlete_profiles
      (tenant_id, member_id, athlete_code, gender, county, membership_status)
    VALUES (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
      nullif(p_profile->>'gender',''), nullif(trim(p_profile->>'county'), ''),
      coalesce(nullif(p_profile->>'status',''), 'active'))
    RETURNING id INTO v_profile_id;
  ELSIF p_kind = 'coach' THEN
    INSERT INTO public.sports_coach_profiles
      (tenant_id, member_id, coach_code, specialty, coaching_grade, certificate_valid_until, professional_status)
    VALUES (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
      nullif(trim(p_profile->>'specialty'), ''), nullif(trim(p_profile->>'grade'), ''),
      nullif(p_profile->>'valid_until','')::date, coalesce(nullif(p_profile->>'status',''), 'active'))
    RETURNING id INTO v_profile_id;
  ELSE
    INSERT INTO public.sports_referee_profiles
      (tenant_id, member_id, referee_code, referee_grade, permitted_sports, card_valid_until, activity_status)
    VALUES (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
      nullif(trim(p_profile->>'grade'), ''),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
      nullif(p_profile->>'valid_until','')::date, coalesce(nullif(p_profile->>'status',''), 'active'))
    RETURNING id INTO v_profile_id;
  END IF;
  RETURN v_profile_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_sports_specialist(uuid,text,text,text,text,jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_specialist(uuid,text,text,text,text,jsonb,uuid) TO authenticated;

ALTER TABLE public.sports_honors
  ADD COLUMN IF NOT EXISTS subject_name text,
  ADD COLUMN IF NOT EXISTS document_path text,
  ADD COLUMN IF NOT EXISTS medal_type text CHECK (medal_type IS NULL OR medal_type IN ('gold','silver','bronze')),
  ADD COLUMN IF NOT EXISTS achievement_date date,
  ADD COLUMN IF NOT EXISTS subject_kind text NOT NULL DEFAULT 'person'
    CHECK (subject_kind IN ('person','team')),
  ADD COLUMN IF NOT EXISTS member_id uuid,
  ADD COLUMN IF NOT EXISTS team_name text,
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_honors_member_tenant_fk') THEN
    ALTER TABLE public.sports_honors
      ADD CONSTRAINT sports_honors_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT;
  END IF;
END $$;
ALTER TABLE public.sports_honors
  ADD CONSTRAINT sports_honors_subject_shape_check
  CHECK (
    (subject_kind = 'person' AND team_name IS NULL)
    OR (subject_kind = 'team' AND member_id IS NULL AND team_name IS NOT NULL
        AND char_length(btrim(team_name)) BETWEEN 2 AND 160)
  );
CREATE INDEX IF NOT EXISTS sports_honors_member_idx
  ON public.sports_honors(tenant_id, member_id, achievement_year DESC)
  WHERE member_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sports_honor_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  honor_id uuid NOT NULL,
  member_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_honor_team_member_honor_fk
    FOREIGN KEY (honor_id, tenant_id)
    REFERENCES public.sports_honors(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT sports_honor_team_member_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, honor_id, member_id)
);
ALTER TABLE public.sports_honor_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_honor_team_members FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_honor_team_members FROM PUBLIC, anon, authenticated;
CREATE POLICY sports_honor_team_members_manager_all
  ON public.sports_honor_team_members FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_honor_team_members.tenant_id
      AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_honor_team_members.tenant_id
      AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));
GRANT SELECT, INSERT, DELETE ON public.sports_honor_team_members TO authenticated;
GRANT SELECT (subject_kind, member_id, team_name, is_archived, archived_at, archived_by)
  ON public.sports_honors TO authenticated;


-- Team honors are one canonical honor row, with optional member links; statistics
-- count the honor row once, never once per linked athlete.
CREATE OR REPLACE FUNCTION public.create_sports_team_honor(
  p_tenant_id uuid,
  p_team_name text,
  p_title text,
  p_honor_type text,
  p_competition_name text,
  p_sport_type text,
  p_achievement_year integer,
  p_achievement_date date,
  p_achievement_level text,
  p_medal_type text,
  p_description text,
  p_image_path text,
  p_document_path text,
  p_member_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_honor_id uuid;
  v_user_id uuid := (SELECT auth.uid());
  v_member_id uuid;
BEGIN
  IF v_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = v_user_id
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF char_length(btrim(coalesce(p_team_name,''))) NOT BETWEEN 2 AND 160
     OR char_length(btrim(coalesce(p_title,''))) NOT BETWEEN 2 AND 200
     OR p_honor_type NOT IN ('championship','cup','medal','title','achievement')
     OR p_achievement_year NOT BETWEEN 1900 AND 2200
     OR (p_medal_type IS NOT NULL AND p_medal_type NOT IN ('gold','silver','bronze'))
     OR (p_achievement_level IS NOT NULL AND p_achievement_level NOT IN ('local','provincial','national','international'))
  THEN RAISE EXCEPTION 'Invalid team honor data' USING ERRCODE='22023'; END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(coalesce(p_member_ids,'{}'::uuid[])) AS requested(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.sports_members sm
      WHERE sm.id = requested.id AND sm.tenant_id = p_tenant_id
    )
  ) THEN RAISE EXCEPTION 'Team member outside active organization' USING ERRCODE='23503'; END IF;

  INSERT INTO public.sports_honors (
    tenant_id, subject_kind, team_name, honor_type, title, competition_name,
    sport_type, achievement_year, achievement_date, achievement_level, medal_type,
    description, image_path, document_path, consent_status, is_public, created_by
  ) VALUES (
    p_tenant_id, 'team', trim(p_team_name), p_honor_type, trim(p_title),
    nullif(trim(coalesce(p_competition_name,'')), ''),
    nullif(trim(coalesce(p_sport_type,'')), ''), p_achievement_year,
    coalesce(p_achievement_date, make_date(p_achievement_year,1,1)),
    p_achievement_level, p_medal_type, p_description, p_image_path, p_document_path,
    'not_required', false, v_user_id
  ) RETURNING id INTO v_honor_id;

  FOREACH v_member_id IN ARRAY coalesce(p_member_ids,'{}'::uuid[]) LOOP
    INSERT INTO public.sports_honor_team_members(tenant_id,honor_id,member_id)
    VALUES (p_tenant_id,v_honor_id,v_member_id);
  END LOOP;
  RETURN v_honor_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_sports_team_honor(uuid,text,text,text,text,text,integer,date,text,text,text,text,text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_team_honor(uuid,text,text,text,text,text,integer,date,text,text,text,text,text,uuid[]) TO authenticated;


-- Public Hall of Fame uses the same canonical source and exposes team names as the
-- display label. Team records are not treated as personal identity consent.
CREATE OR REPLACE FUNCTION public.get_public_sports_honors(p_tenant_slug text)
RETURNS TABLE (
  id uuid, honor_type text, title text, competition_name text, sport_type text,
  achievement_year integer, achievement_level text, description text,
  image_path text, recipient_display text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT h.id, h.honor_type, h.title, h.competition_name, h.sport_type,
         h.achievement_year, h.achievement_level, h.description,
         h.image_path,
         CASE WHEN h.subject_kind = 'team' THEN h.team_name ELSE h.recipient_display END
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id = h.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND h.is_public = true AND h.is_archived = false
    AND h.consent_status <> 'revoked'
    AND (h.subject_kind = 'team' OR
      ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.id = p_honor_id AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_path = p_path AND t.status = 'active'
      AND h.is_public = true AND h.is_archived = false
      AND h.consent_status <> 'revoked'
      AND (h.subject_kind = 'team' OR
        ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon, authenticated;

COMMIT;
