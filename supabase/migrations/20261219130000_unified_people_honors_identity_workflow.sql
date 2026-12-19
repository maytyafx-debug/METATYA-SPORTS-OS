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
  to_review_status text NOT NULL CHECK (to_review_status IN ('pending','verified','needs_info','rejected')),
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

CREATE OR REPLACE FUNCTION public.review_sports_member_identity(
  p_member_id uuid,
  p_review_status text,
  p_note text DEFAULT NULL,
  p_activate boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
  v_activated boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_review_status NOT IN ('pending','verified','needs_info','rejected') THEN
    RAISE EXCEPTION 'invalid identity review status' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id = p_member_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sm.tenant_id AND tm.user_id = auth.uid()
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002'; END IF;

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
      membership_activated_by = CASE WHEN coalesce(p_activate,false) THEN auth.uid() ELSE membership_activated_by END
  WHERE id = p_member_id AND tenant_id = v_member.tenant_id;

  v_activated := coalesce(p_activate,false);
  INSERT INTO public.sports_member_identity_decisions
    (tenant_id, member_id, actor_id, from_review_status, to_review_status, activated, note)
  VALUES
    (v_member.tenant_id, p_member_id, auth.uid(), v_member.identity_review_status,
     p_review_status, v_activated, v_note);

  RETURN jsonb_build_object(
    'member_id', p_member_id,
    'identity_review_status', p_review_status,
    'status', CASE WHEN v_activated THEN 'active' ELSE v_member.status END,
    'activated', v_activated
  );
END;
$$;
REVOKE ALL ON FUNCTION public.review_sports_member_identity(uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_identity(uuid,text,text,boolean) TO authenticated;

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
  ADD COLUMN IF NOT EXISTS subject_kind text NOT NULL DEFAULT 'person'
    CHECK (subject_kind IN ('person','team')),
  ADD COLUMN IF NOT EXISTS member_id uuid,
  ADD COLUMN IF NOT EXISTS team_name text;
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

COMMIT;
