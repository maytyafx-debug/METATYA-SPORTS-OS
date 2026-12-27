-- Shared Core: canonical person directory, duplicate detection and audited record consolidation.
-- Additive only: merged source records remain in sports_members and all audit evidence is retained.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS merged_into_member_id uuid,
  ADD COLUMN IF NOT EXISTS merged_at timestamptz,
  ADD COLUMN IF NOT EXISTS merged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sports_members_merged_into_member_tenant_fk'
  ) THEN
    ALTER TABLE public.sports_members
      ADD CONSTRAINT sports_members_merged_into_member_tenant_fk
      FOREIGN KEY (merged_into_member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sports_members_not_merged_into_self_check'
  ) THEN
    ALTER TABLE public.sports_members
      ADD CONSTRAINT sports_members_not_merged_into_self_check
      CHECK (merged_into_member_id IS NULL OR merged_into_member_id <> id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS sports_members_active_directory_idx
  ON public.sports_members (tenant_id, full_name)
  WHERE merged_into_member_id IS NULL;

CREATE TABLE IF NOT EXISTS public.sports_member_record_merges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  source_member_id uuid NOT NULL,
  canonical_member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  identity_match_method text NOT NULL CHECK (identity_match_method = 'verified_national_id'),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 8 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_member_record_merges_not_self_check CHECK (source_member_id <> canonical_member_id),
  CONSTRAINT sports_member_record_merges_source_unique UNIQUE (tenant_id, source_member_id),
  CONSTRAINT sports_member_record_merges_source_fk
    FOREIGN KEY (source_member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_record_merges_canonical_fk
    FOREIGN KEY (canonical_member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);

ALTER TABLE public.sports_member_record_merges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_record_merges FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_record_merges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_member_record_merges TO authenticated;

CREATE POLICY sports_member_record_merges_manager_read
  ON public.sports_member_record_merges FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_record_merges.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ));

CREATE OR REPLACE FUNCTION public.is_valid_iranian_national_id(p_value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
DECLARE
  v_sum integer := 0;
  v_digit integer;
  v_remainder integer;
  i integer;
BEGIN
  IF p_value !~ '^[0-9]{10}
  END IF;
  FOR i IN 1..9 LOOP
    v_sum := v_sum + substring(p_value FROM i FOR 1)::integer * (11 - i);
  END LOOP;
  v_remainder := v_sum % 11;
  v_digit := substring(p_value FROM 10 FOR 1)::integer;
  RETURN CASE WHEN v_remainder < 2
    THEN v_digit = v_remainder
    ELSE v_digit = 11 - v_remainder
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_sports_member_private_profile(
  p_member_id uuid,
  p_tenant_id uuid,
  p_phone text,
  p_county text,
  p_national_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_phone text := nullif(trim(coalesce(p_phone,'')), '');
  v_county text := nullif(trim(coalesce(p_county,'')), '');
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;
  IF v_phone IS NOT NULL AND char_length(v_phone) > 30 THEN
    RAISE EXCEPTION 'phone is too long' USING ERRCODE='22023';
  END IF;
  IF v_county IS NOT NULL AND char_length(v_county) > 100 THEN
    RAISE EXCEPTION 'county is too long' USING ERRCODE='22023';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members sm
    WHERE sm.id = p_member_id AND sm.tenant_id = p_tenant_id
      AND sm.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'member not found or already merged' USING ERRCODE='P0002';
  END IF;

  UPDATE public.sports_members
  SET phone = v_phone,
      county = v_county
  WHERE id = p_member_id AND tenant_id = p_tenant_id;

  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE 'UPDATE public.sports_athlete_profiles SET county = $1 WHERE member_id = $2 AND tenant_id = $3'
      USING v_county, p_member_id, p_tenant_id;
  END IF;

  INSERT INTO public.sports_member_private_identity
    (tenant_id, member_id, national_id, updated_at, updated_by)
  VALUES (p_tenant_id, p_member_id, v_national_id, now(), auth.uid())
  ON CONFLICT (tenant_id, member_id) DO UPDATE
    SET national_id = EXCLUDED.national_id,
        updated_at = now(), updated_by = auth.uid();

  RETURN jsonb_build_object('member_id', p_member_id, 'saved', true);
END;
$$;

REVOKE ALL ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_unique_member_national_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Access to this table is already restricted by forced RLS and manager-only policy.
  -- This trigger only enforces uniqueness, including for privileged service operations.

  IF NEW.national_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Existing legacy duplicates may be reviewed without changing their identity value.
  IF TG_OP = 'UPDATE' AND NEW.national_id IS NOT DISTINCT FROM OLD.national_id THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_valid_iranian_national_id(NEW.national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    NEW.tenant_id::text || ':national-id:' || NEW.national_id, 0
  ));

  IF EXISTS (
    SELECT 1
    FROM public.sports_member_private_identity other_identity
    JOIN public.sports_members other_member
      ON other_member.id = other_identity.member_id
     AND other_member.tenant_id = other_identity.tenant_id
    WHERE other_identity.tenant_id = NEW.tenant_id
      AND other_identity.national_id = NEW.national_id
      AND other_identity.member_id <> NEW.member_id
      AND other_member.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'this national ID is already assigned to another canonical person record' USING ERRCODE='23505';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_unique_member_national_id() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_member_private_identity_unique_national_id
  ON public.sports_member_private_identity;
CREATE TRIGGER sports_member_private_identity_unique_national_id
  BEFORE INSERT OR UPDATE OF national_id ON public.sports_member_private_identity
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_member_national_id();

CREATE OR REPLACE FUNCTION public.normalize_sports_person_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT lower(regexp_replace(
    replace(replace(trim(p_name), 'ي', 'ی'), 'ك', 'ک'),
    '[[:space:]‌ـ.,،-]+', '', 'g'
  ));
$$;

CREATE OR REPLACE FUNCTION public.sports_person_name_distance(p_left text, p_right text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
DECLARE
  v_left text := public.normalize_sports_person_name(p_left);
  v_right text := public.normalize_sports_person_name(p_right);
  v_left_len integer := char_length(v_left);
  v_right_len integer := char_length(v_right);
  v_previous integer[];
  v_current integer[];
  i integer;
  j integer;
  v_cost integer;
BEGIN
  IF v_left_len > 150 OR v_right_len > 150 THEN RETURN 999; END IF;
  v_previous := array_fill(0, ARRAY[v_right_len + 1]);
  FOR j IN 0..v_right_len LOOP
    v_previous[j + 1] := j;
  END LOOP;
  FOR i IN 1..v_left_len LOOP
    v_current := array_fill(0, ARRAY[v_right_len + 1]);
    v_current[1] := i;
    FOR j IN 1..v_right_len LOOP
      v_cost := CASE WHEN substring(v_left FROM i FOR 1) = substring(v_right FROM j FOR 1) THEN 0 ELSE 1 END;
      v_current[j + 1] := least(
        v_previous[j + 1] + 1,
        v_current[j] + 1,
        v_previous[j] + v_cost
      );
    END LOOP;
    v_previous := v_current;
  END LOOP;
  RETURN v_previous[v_right_len + 1];
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_sports_person_name(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sports_person_name_distance(text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.find_sports_member_duplicate_candidates(
  p_tenant_id uuid,
  p_full_name text,
  p_national_id text DEFAULT NULL
)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  sport_type text,
  membership_number text,
  status text,
  match_reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_name text;
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin','staff')
  ) THEN
    RAISE EXCEPTION 'member directory access required' USING ERRCODE='42501';
  END IF;

  IF v_national_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'private identity matching requires manager access' USING ERRCODE='42501';
  END IF;

  v_name := public.normalize_sports_person_name(coalesce(p_full_name,''));
  IF char_length(v_name) < 2 OR char_length(v_name) > 150 THEN
    RAISE EXCEPTION 'a valid full name is required' USING ERRCODE='22023';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  SELECT sm.id, sm.full_name, sm.sport_type, sm.membership_number::text, sm.status,
    CASE
      WHEN v_national_id IS NOT NULL AND pi.national_id = v_national_id THEN 'verified_national_id'
      ELSE 'similar_name'
    END
  FROM public.sports_members sm
  LEFT JOIN public.sports_member_private_identity pi
    ON pi.tenant_id = sm.tenant_id AND pi.member_id = sm.id
  WHERE sm.tenant_id = p_tenant_id
    AND sm.merged_into_member_id IS NULL
    AND (
      (v_national_id IS NOT NULL AND pi.national_id = v_national_id)
      OR public.normalize_sports_person_name(sm.full_name) = v_name
      OR public.normalize_sports_person_name(sm.full_name) LIKE '%' || v_name || '%'
      OR v_name LIKE '%' || public.normalize_sports_person_name(sm.full_name) || '%'
      OR (
        char_length(v_name) >= 5
        AND char_length(public.normalize_sports_person_name(sm.full_name)) >= 5
        AND public.sports_person_name_distance(sm.full_name, p_full_name)
          <= CASE WHEN greatest(char_length(v_name), char_length(public.normalize_sports_person_name(sm.full_name))) <= 8 THEN 1 ELSE 2 END
      )
    )
  ORDER BY
    CASE WHEN v_national_id IS NOT NULL AND pi.national_id = v_national_id THEN 0 ELSE 1 END,
    public.sports_person_name_distance(sm.full_name, p_full_name),
    sm.full_name
  LIMIT 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_sports_member_record(
  p_tenant_id uuid,
  p_full_name text,
  p_sport_type text,
  p_sport_catalogue_id uuid,
  p_category text,
  p_phone text DEFAULT NULL,
  p_county text DEFAULT NULL,
  p_national_id text DEFAULT NULL,
  p_confirm_distinct_person boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text;
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
  v_candidates jsonb := '[]'::jsonb;
  v_exact_identity_match boolean := false;
  v_member public.sports_members%ROWTYPE;
BEGIN
  SELECT tm.role INTO v_role
  FROM public.sports_tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
    AND tm.status = 'active' AND tm.role IN ('owner','admin','staff')
  LIMIT 1;
  IF auth.uid() IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'member creation access required' USING ERRCODE='42501';
  END IF;

  IF char_length(trim(coalesce(p_full_name,''))) < 2
     OR char_length(trim(p_full_name)) > 150
     OR char_length(coalesce(p_sport_type,'')) > 100
     OR char_length(coalesce(p_category,'')) > 100
     OR char_length(coalesce(p_phone,'')) > 30
     OR char_length(coalesce(p_county,'')) > 100 THEN
    RAISE EXCEPTION 'member profile fields are invalid' USING ERRCODE='22023';
  END IF;

  IF (p_phone IS NOT NULL OR p_county IS NOT NULL OR v_national_id IS NOT NULL)
     AND v_role NOT IN ('owner','admin') THEN
    RAISE EXCEPTION 'private profile fields require manager access' USING ERRCODE='42501';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  -- Serialize person creation within this tenant so name and ID checks cannot race.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':person-create', 0));
  IF v_national_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':national-id:' || v_national_id, 0));
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(candidate)), '[]'::jsonb),
         coalesce(bool_or(candidate.match_reason = 'verified_national_id'), false)
    INTO v_candidates, v_exact_identity_match
  FROM public.find_sports_member_duplicate_candidates(p_tenant_id, p_full_name, v_national_id) candidate;

  IF jsonb_array_length(v_candidates) > 0
     AND (v_exact_identity_match OR coalesce(p_confirm_distinct_person,false) IS NOT TRUE) THEN
    RETURN jsonb_build_object(
      'created', false,
      'duplicateCandidates', v_candidates,
      'exactIdentityMatch', v_exact_identity_match
    );
  END IF;

  INSERT INTO public.sports_members
    (tenant_id, full_name, sport_type, sport_catalogue_id, category)
  VALUES
    (p_tenant_id, trim(p_full_name), nullif(trim(coalesce(p_sport_type,'')), ''),
     p_sport_catalogue_id, nullif(trim(coalesce(p_category,'')), ''))
  RETURNING * INTO v_member;

  IF p_phone IS NOT NULL OR p_county IS NOT NULL OR v_national_id IS NOT NULL THEN
    PERFORM public.save_sports_member_private_profile(
      v_member.id, p_tenant_id, p_phone, p_county, v_national_id
    );
  END IF;

  RETURN jsonb_build_object(
    'created', true,
    'member', jsonb_build_object(
      'id', v_member.id,
      'full_name', v_member.full_name,
      'sport_type', v_member.sport_type,
      'sport_catalogue_id', v_member.sport_catalogue_id,
      'membership_number', v_member.membership_number,
      'category', v_member.category,
      'status', v_member.status
    ),
    'privateProfileSaved', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_sports_member_record(uuid,text,text,uuid,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_member_record(uuid,text,text,uuid,text,text,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.merge_sports_member_records(
  p_tenant_id uuid,
  p_source_member_id uuid,
  p_canonical_member_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_source public.sports_members%ROWTYPE;
  v_canonical public.sports_members%ROWTYPE;
  v_source_national_id text;
  v_canonical_national_id text;
  v_reason text := nullif(trim(coalesce(p_reason,'')), '');
  v_relation record;
  v_has_role_conflict boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;
  IF p_source_member_id IS NULL OR p_canonical_member_id IS NULL
     OR p_source_member_id = p_canonical_member_id
     OR v_reason IS NULL OR char_length(v_reason) < 8 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'valid source, canonical record and merge reason are required' USING ERRCODE='22023';
  END IF;

  -- Lock both rows in stable UUID order to avoid reverse-merge deadlocks.
  PERFORM 1 FROM public.sports_members
  WHERE tenant_id = p_tenant_id AND id IN (p_source_member_id, p_canonical_member_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_source FROM public.sports_members
  WHERE id = p_source_member_id AND tenant_id = p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'source member not found' USING ERRCODE='P0002'; END IF;

  SELECT * INTO v_canonical FROM public.sports_members
  WHERE id = p_canonical_member_id AND tenant_id = p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'canonical member not found' USING ERRCODE='P0002'; END IF;

  IF v_source.merged_into_member_id IS NOT NULL OR v_canonical.merged_into_member_id IS NOT NULL THEN
    RAISE EXCEPTION 'a source or canonical record is already merged' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sports_member_record_merges m
    WHERE m.tenant_id = p_tenant_id AND m.canonical_member_id = p_source_member_id
  ) THEN
    RAISE EXCEPTION 'source record is already a canonical root; choose the root record' USING ERRCODE='23514';
  END IF;

  SELECT national_id INTO v_source_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id = p_tenant_id AND member_id = p_source_member_id;
  SELECT national_id INTO v_canonical_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id = p_tenant_id AND member_id = p_canonical_member_id;

  IF v_source_national_id IS NULL OR v_canonical_national_id IS NULL
     OR v_source_national_id <> v_canonical_national_id
     OR NOT public.is_valid_iranian_national_id(v_source_national_id) THEN
    RAISE EXCEPTION 'records can only be merged when the same valid national ID is recorded' USING ERRCODE='23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id = p_tenant_id AND d.member_id = p_source_member_id
      AND d.document_type = 'national_id' AND d.review_status = 'approved'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id = p_tenant_id AND d.member_id = p_canonical_member_id
      AND d.document_type = 'national_id' AND d.review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'both records require an approved national ID document before merge' USING ERRCODE='23514';
  END IF;

  -- Never silently discard two role profiles of the same kind. Optional historical
  -- specialist tables are checked dynamically so a clean migration replay remains valid.
  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_athlete_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_athlete_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have athlete profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;
  IF to_regclass('public.sports_coach_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_coach_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_coach_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have coach profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;
  IF to_regclass('public.sports_referee_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_referee_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_referee_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have referee profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;

  IF v_source.birth_date IS NOT NULL AND v_canonical.birth_date IS NOT NULL
     AND v_source.birth_date <> v_canonical.birth_date THEN
    RAISE EXCEPTION 'birth dates conflict; reconcile private identity data before merging' USING ERRCODE='23514';
  END IF;

  UPDATE public.sports_members
  SET birth_date = coalesce(birth_date, v_source.birth_date),
      phone = coalesce(phone, v_source.phone),
      county = coalesce(county, v_source.county)
  WHERE id = p_canonical_member_id AND tenant_id = p_tenant_id;

  -- Copy only missing private values into the canonical private row. Keep the source
  -- private row intact as audit evidence; existing canonical values always take precedence.
  IF to_regclass('public.sports_member_private') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.sports_member_private source_private
      JOIN public.sports_member_private canonical_private
        ON canonical_private.tenant_id = source_private.tenant_id
       AND canonical_private.member_id = p_canonical_member_id
      WHERE source_private.tenant_id = p_tenant_id
        AND source_private.member_id = p_source_member_id
        AND source_private.birth_date IS NOT NULL
        AND canonical_private.birth_date IS NOT NULL
        AND source_private.birth_date <> canonical_private.birth_date
    ) THEN
      RAISE EXCEPTION 'private birth dates conflict; reconcile private identity data before merging' USING ERRCODE='23514';
    END IF;

    INSERT INTO public.sports_member_private
      (tenant_id, member_id, birth_date, phone_encrypted, national_id_encrypted)
    SELECT tenant_id, p_canonical_member_id, birth_date, phone_encrypted, national_id_encrypted
    FROM public.sports_member_private
    WHERE tenant_id = p_tenant_id AND member_id = p_source_member_id
    ON CONFLICT (tenant_id, member_id) DO UPDATE
      SET birth_date = coalesce(public.sports_member_private.birth_date, EXCLUDED.birth_date),
          phone_encrypted = coalesce(public.sports_member_private.phone_encrypted, EXCLUDED.phone_encrypted),
          national_id_encrypted = coalesce(public.sports_member_private.national_id_encrypted, EXCLUDED.national_id_encrypted),
          updated_at = now();
  END IF;

  -- Transfer operational associations. Historical/audit tables deliberately remain attached to
  -- the source record so the original evidence and chronology are not rewritten.
  FOR v_relation IN
    SELECT * FROM (VALUES
      ('sports_athlete_profiles','member_id',true),
      ('sports_coach_profiles','member_id',true),
      ('sports_referee_profiles','member_id',true),
      ('sports_board_membership_terms','member_id',true),
      ('sports_competition_registrations','member_id',true),
      ('sports_honors','member_id',true),
      ('sports_results','member_id',true),
      ('sports_honor_team_members','member_id',true),
      ('sports_member_accounts','member_id',true),
      ('sports_team_assignments','member_id',true),
      ('sports_team_members','member_id',true),
      ('sports_public_inquiries','created_member_id',false),
      ('sports_public_inquiry_decisions','created_member_id',false)
    ) AS rel(table_name,column_name,tenant_scoped)
  LOOP
    IF to_regclass(format('public.%I', v_relation.table_name)) IS NOT NULL THEN
      IF v_relation.tenant_scoped THEN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = $2 AND tenant_id = $3',
          v_relation.table_name, v_relation.column_name, v_relation.column_name)
          USING p_canonical_member_id, p_source_member_id, p_tenant_id;
      ELSE
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = $2',
          v_relation.table_name, v_relation.column_name, v_relation.column_name)
          USING p_canonical_member_id, p_source_member_id;
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.sports_member_record_merges
    (tenant_id,source_member_id,canonical_member_id,actor_id,identity_match_method,reason)
  VALUES
    (p_tenant_id,p_source_member_id,p_canonical_member_id,auth.uid(),'verified_national_id',v_reason);

  UPDATE public.sports_members
  SET merged_into_member_id = p_canonical_member_id,
      merged_at = now(),
      merged_by = auth.uid()
  WHERE id = p_source_member_id AND tenant_id = p_tenant_id;

  RETURN jsonb_build_object(
    'merged', true,
    'source_member_id', p_source_member_id,
    'canonical_member_id', p_canonical_member_id,
    'audit_recorded', true,
    'source_record_retained', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_iranian_national_id(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.find_sports_member_duplicate_candidates(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.merge_sports_member_records(uuid,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_iranian_national_id(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.find_sports_member_duplicate_candidates(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_sports_member_records(uuid,uuid,uuid,text) TO authenticated;

COMMIT;
 OR p_value = repeat(substring(p_value FROM 1 FOR 1), 10) THEN
    RETURN false;
  END IF;
  FOR i IN 1..9 LOOP
    v_sum := v_sum + substring(p_value FROM i FOR 1)::integer * (11 - i);
  END LOOP;
  v_remainder := v_sum % 11;
  v_digit := substring(p_value FROM 10 FOR 1)::integer;
  RETURN CASE WHEN v_remainder < 2
    THEN v_digit = v_remainder
    ELSE v_digit = 11 - v_remainder
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_sports_member_private_profile(
  p_member_id uuid,
  p_tenant_id uuid,
  p_phone text,
  p_county text,
  p_national_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_phone text := nullif(trim(coalesce(p_phone,'')), '');
  v_county text := nullif(trim(coalesce(p_county,'')), '');
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;
  IF v_phone IS NOT NULL AND char_length(v_phone) > 30 THEN
    RAISE EXCEPTION 'phone is too long' USING ERRCODE='22023';
  END IF;
  IF v_county IS NOT NULL AND char_length(v_county) > 100 THEN
    RAISE EXCEPTION 'county is too long' USING ERRCODE='22023';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members sm
    WHERE sm.id = p_member_id AND sm.tenant_id = p_tenant_id
      AND sm.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'member not found or already merged' USING ERRCODE='P0002';
  END IF;

  UPDATE public.sports_members
  SET phone = v_phone,
      county = v_county
  WHERE id = p_member_id AND tenant_id = p_tenant_id;

  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE 'UPDATE public.sports_athlete_profiles SET county = $1 WHERE member_id = $2 AND tenant_id = $3'
      USING v_county, p_member_id, p_tenant_id;
  END IF;

  INSERT INTO public.sports_member_private_identity
    (tenant_id, member_id, national_id, updated_at, updated_by)
  VALUES (p_tenant_id, p_member_id, v_national_id, now(), auth.uid())
  ON CONFLICT (tenant_id, member_id) DO UPDATE
    SET national_id = EXCLUDED.national_id,
        updated_at = now(), updated_by = auth.uid();

  RETURN jsonb_build_object('member_id', p_member_id, 'saved', true);
END;
$$;

REVOKE ALL ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_unique_member_national_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Access to this table is already restricted by forced RLS and manager-only policy.
  -- This trigger only enforces uniqueness, including for privileged service operations.

  IF NEW.national_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Existing legacy duplicates may be reviewed without changing their identity value.
  IF TG_OP = 'UPDATE' AND NEW.national_id IS NOT DISTINCT FROM OLD.national_id THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_valid_iranian_national_id(NEW.national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    NEW.tenant_id::text || ':national-id:' || NEW.national_id, 0
  ));

  IF EXISTS (
    SELECT 1
    FROM public.sports_member_private_identity other_identity
    JOIN public.sports_members other_member
      ON other_member.id = other_identity.member_id
     AND other_member.tenant_id = other_identity.tenant_id
    WHERE other_identity.tenant_id = NEW.tenant_id
      AND other_identity.national_id = NEW.national_id
      AND other_identity.member_id <> NEW.member_id
      AND other_member.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'this national ID is already assigned to another canonical person record' USING ERRCODE='23505';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_unique_member_national_id() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_member_private_identity_unique_national_id
  ON public.sports_member_private_identity;
CREATE TRIGGER sports_member_private_identity_unique_national_id
  BEFORE INSERT OR UPDATE OF national_id ON public.sports_member_private_identity
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_member_national_id();

CREATE OR REPLACE FUNCTION public.normalize_sports_person_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT lower(regexp_replace(
    replace(replace(trim(p_name), 'ي', 'ی'), 'ك', 'ک'),
    '[[:space:]‌ـ.,،-]+', '', 'g'
  ));
$$;

CREATE OR REPLACE FUNCTION public.sports_person_name_distance(p_left text, p_right text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
DECLARE
  v_left text := public.normalize_sports_person_name(p_left);
  v_right text := public.normalize_sports_person_name(p_right);
  v_left_len integer := char_length(v_left);
  v_right_len integer := char_length(v_right);
  v_previous integer[];
  v_current integer[];
  i integer;
  j integer;
  v_cost integer;
BEGIN
  IF v_left_len > 150 OR v_right_len > 150 THEN RETURN 999; END IF;
  v_previous := array_fill(0, ARRAY[v_right_len + 1]);
  FOR j IN 0..v_right_len LOOP
    v_previous[j + 1] := j;
  END LOOP;
  FOR i IN 1..v_left_len LOOP
    v_current := array_fill(0, ARRAY[v_right_len + 1]);
    v_current[1] := i;
    FOR j IN 1..v_right_len LOOP
      v_cost := CASE WHEN substring(v_left FROM i FOR 1) = substring(v_right FROM j FOR 1) THEN 0 ELSE 1 END;
      v_current[j + 1] := least(
        v_previous[j + 1] + 1,
        v_current[j] + 1,
        v_previous[j] + v_cost
      );
    END LOOP;
    v_previous := v_current;
  END LOOP;
  RETURN v_previous[v_right_len + 1];
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_sports_person_name(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sports_person_name_distance(text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.find_sports_member_duplicate_candidates(
  p_tenant_id uuid,
  p_full_name text,
  p_national_id text DEFAULT NULL
)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  sport_type text,
  membership_number text,
  status text,
  match_reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_name text;
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin','staff')
  ) THEN
    RAISE EXCEPTION 'member directory access required' USING ERRCODE='42501';
  END IF;

  IF v_national_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'private identity matching requires manager access' USING ERRCODE='42501';
  END IF;

  v_name := public.normalize_sports_person_name(coalesce(p_full_name,''));
  IF char_length(v_name) < 2 OR char_length(v_name) > 150 THEN
    RAISE EXCEPTION 'a valid full name is required' USING ERRCODE='22023';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  SELECT sm.id, sm.full_name, sm.sport_type, sm.membership_number::text, sm.status,
    CASE
      WHEN v_national_id IS NOT NULL AND pi.national_id = v_national_id THEN 'verified_national_id'
      ELSE 'similar_name'
    END
  FROM public.sports_members sm
  LEFT JOIN public.sports_member_private_identity pi
    ON pi.tenant_id = sm.tenant_id AND pi.member_id = sm.id
  WHERE sm.tenant_id = p_tenant_id
    AND sm.merged_into_member_id IS NULL
    AND (
      (v_national_id IS NOT NULL AND pi.national_id = v_national_id)
      OR public.normalize_sports_person_name(sm.full_name) = v_name
      OR public.normalize_sports_person_name(sm.full_name) LIKE '%' || v_name || '%'
      OR v_name LIKE '%' || public.normalize_sports_person_name(sm.full_name) || '%'
      OR (
        char_length(v_name) >= 5
        AND char_length(public.normalize_sports_person_name(sm.full_name)) >= 5
        AND public.sports_person_name_distance(sm.full_name, p_full_name)
          <= CASE WHEN greatest(char_length(v_name), char_length(public.normalize_sports_person_name(sm.full_name))) <= 8 THEN 1 ELSE 2 END
      )
    )
  ORDER BY
    CASE WHEN v_national_id IS NOT NULL AND pi.national_id = v_national_id THEN 0 ELSE 1 END,
    public.sports_person_name_distance(sm.full_name, p_full_name),
    sm.full_name
  LIMIT 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_sports_member_record(
  p_tenant_id uuid,
  p_full_name text,
  p_sport_type text,
  p_sport_catalogue_id uuid,
  p_category text,
  p_phone text DEFAULT NULL,
  p_county text DEFAULT NULL,
  p_national_id text DEFAULT NULL,
  p_confirm_distinct_person boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text;
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
  v_candidates jsonb := '[]'::jsonb;
  v_exact_identity_match boolean := false;
  v_member public.sports_members%ROWTYPE;
BEGIN
  SELECT tm.role INTO v_role
  FROM public.sports_tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
    AND tm.status = 'active' AND tm.role IN ('owner','admin','staff')
  LIMIT 1;
  IF auth.uid() IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'member creation access required' USING ERRCODE='42501';
  END IF;

  IF char_length(trim(coalesce(p_full_name,''))) < 2
     OR char_length(trim(p_full_name)) > 150
     OR char_length(coalesce(p_sport_type,'')) > 100
     OR char_length(coalesce(p_category,'')) > 100
     OR char_length(coalesce(p_phone,'')) > 30
     OR char_length(coalesce(p_county,'')) > 100 THEN
    RAISE EXCEPTION 'member profile fields are invalid' USING ERRCODE='22023';
  END IF;

  IF (p_phone IS NOT NULL OR p_county IS NOT NULL OR v_national_id IS NOT NULL)
     AND v_role NOT IN ('owner','admin') THEN
    RAISE EXCEPTION 'private profile fields require manager access' USING ERRCODE='42501';
  END IF;
  IF v_national_id IS NOT NULL AND NOT public.is_valid_iranian_national_id(v_national_id) THEN
    RAISE EXCEPTION 'national ID checksum is invalid' USING ERRCODE='22023';
  END IF;

  -- Serialize person creation within this tenant so name and ID checks cannot race.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':person-create', 0));
  IF v_national_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':national-id:' || v_national_id, 0));
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(candidate)), '[]'::jsonb),
         coalesce(bool_or(candidate.match_reason = 'verified_national_id'), false)
    INTO v_candidates, v_exact_identity_match
  FROM public.find_sports_member_duplicate_candidates(p_tenant_id, p_full_name, v_national_id) candidate;

  IF jsonb_array_length(v_candidates) > 0
     AND (v_exact_identity_match OR coalesce(p_confirm_distinct_person,false) IS NOT TRUE) THEN
    RETURN jsonb_build_object(
      'created', false,
      'duplicateCandidates', v_candidates,
      'exactIdentityMatch', v_exact_identity_match
    );
  END IF;

  INSERT INTO public.sports_members
    (tenant_id, full_name, sport_type, sport_catalogue_id, category)
  VALUES
    (p_tenant_id, trim(p_full_name), nullif(trim(coalesce(p_sport_type,'')), ''),
     p_sport_catalogue_id, nullif(trim(coalesce(p_category,'')), ''))
  RETURNING * INTO v_member;

  IF p_phone IS NOT NULL OR p_county IS NOT NULL OR v_national_id IS NOT NULL THEN
    PERFORM public.save_sports_member_private_profile(
      v_member.id, p_tenant_id, p_phone, p_county, v_national_id
    );
  END IF;

  RETURN jsonb_build_object(
    'created', true,
    'member', jsonb_build_object(
      'id', v_member.id,
      'full_name', v_member.full_name,
      'sport_type', v_member.sport_type,
      'sport_catalogue_id', v_member.sport_catalogue_id,
      'membership_number', v_member.membership_number,
      'category', v_member.category,
      'status', v_member.status
    ),
    'privateProfileSaved', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_sports_member_record(uuid,text,text,uuid,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_member_record(uuid,text,text,uuid,text,text,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.merge_sports_member_records(
  p_tenant_id uuid,
  p_source_member_id uuid,
  p_canonical_member_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_source public.sports_members%ROWTYPE;
  v_canonical public.sports_members%ROWTYPE;
  v_source_national_id text;
  v_canonical_national_id text;
  v_reason text := nullif(trim(coalesce(p_reason,'')), '');
  v_relation record;
  v_has_role_conflict boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;
  IF p_source_member_id IS NULL OR p_canonical_member_id IS NULL
     OR p_source_member_id = p_canonical_member_id
     OR v_reason IS NULL OR char_length(v_reason) < 8 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'valid source, canonical record and merge reason are required' USING ERRCODE='22023';
  END IF;

  -- Lock both rows in stable UUID order to avoid reverse-merge deadlocks.
  PERFORM 1 FROM public.sports_members
  WHERE tenant_id = p_tenant_id AND id IN (p_source_member_id, p_canonical_member_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_source FROM public.sports_members
  WHERE id = p_source_member_id AND tenant_id = p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'source member not found' USING ERRCODE='P0002'; END IF;

  SELECT * INTO v_canonical FROM public.sports_members
  WHERE id = p_canonical_member_id AND tenant_id = p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'canonical member not found' USING ERRCODE='P0002'; END IF;

  IF v_source.merged_into_member_id IS NOT NULL OR v_canonical.merged_into_member_id IS NOT NULL THEN
    RAISE EXCEPTION 'a source or canonical record is already merged' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sports_member_record_merges m
    WHERE m.tenant_id = p_tenant_id AND m.canonical_member_id = p_source_member_id
  ) THEN
    RAISE EXCEPTION 'source record is already a canonical root; choose the root record' USING ERRCODE='23514';
  END IF;

  SELECT national_id INTO v_source_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id = p_tenant_id AND member_id = p_source_member_id;
  SELECT national_id INTO v_canonical_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id = p_tenant_id AND member_id = p_canonical_member_id;

  IF v_source_national_id IS NULL OR v_canonical_national_id IS NULL
     OR v_source_national_id <> v_canonical_national_id
     OR NOT public.is_valid_iranian_national_id(v_source_national_id) THEN
    RAISE EXCEPTION 'records can only be merged when the same valid national ID is recorded' USING ERRCODE='23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id = p_tenant_id AND d.member_id = p_source_member_id
      AND d.document_type = 'national_id' AND d.review_status = 'approved'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id = p_tenant_id AND d.member_id = p_canonical_member_id
      AND d.document_type = 'national_id' AND d.review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'both records require an approved national ID document before merge' USING ERRCODE='23514';
  END IF;

  -- Never silently discard two role profiles of the same kind. Optional historical
  -- specialist tables are checked dynamically so a clean migration replay remains valid.
  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_athlete_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_athlete_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have athlete profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;
  IF to_regclass('public.sports_coach_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_coach_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_coach_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have coach profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;
  IF to_regclass('public.sports_referee_profiles') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sports_referee_profiles WHERE tenant_id=$1 AND member_id=$2)
                    AND EXISTS (SELECT 1 FROM public.sports_referee_profiles WHERE tenant_id=$1 AND member_id=$3)'
      INTO v_has_role_conflict USING p_tenant_id,p_source_member_id,p_canonical_member_id;
    IF v_has_role_conflict THEN
      RAISE EXCEPTION 'both records have referee profiles; reconcile that role before merging' USING ERRCODE='23505';
    END IF;
  END IF;

  IF v_source.birth_date IS NOT NULL AND v_canonical.birth_date IS NOT NULL
     AND v_source.birth_date <> v_canonical.birth_date THEN
    RAISE EXCEPTION 'birth dates conflict; reconcile private identity data before merging' USING ERRCODE='23514';
  END IF;

  UPDATE public.sports_members
  SET birth_date = coalesce(birth_date, v_source.birth_date),
      phone = coalesce(phone, v_source.phone),
      county = coalesce(county, v_source.county)
  WHERE id = p_canonical_member_id AND tenant_id = p_tenant_id;

  -- Copy only missing private values into the canonical private row. Keep the source
  -- private row intact as audit evidence; existing canonical values always take precedence.
  IF to_regclass('public.sports_member_private') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.sports_member_private source_private
      JOIN public.sports_member_private canonical_private
        ON canonical_private.tenant_id = source_private.tenant_id
       AND canonical_private.member_id = p_canonical_member_id
      WHERE source_private.tenant_id = p_tenant_id
        AND source_private.member_id = p_source_member_id
        AND source_private.birth_date IS NOT NULL
        AND canonical_private.birth_date IS NOT NULL
        AND source_private.birth_date <> canonical_private.birth_date
    ) THEN
      RAISE EXCEPTION 'private birth dates conflict; reconcile private identity data before merging' USING ERRCODE='23514';
    END IF;

    INSERT INTO public.sports_member_private
      (tenant_id, member_id, birth_date, phone_encrypted, national_id_encrypted)
    SELECT tenant_id, p_canonical_member_id, birth_date, phone_encrypted, national_id_encrypted
    FROM public.sports_member_private
    WHERE tenant_id = p_tenant_id AND member_id = p_source_member_id
    ON CONFLICT (tenant_id, member_id) DO UPDATE
      SET birth_date = coalesce(public.sports_member_private.birth_date, EXCLUDED.birth_date),
          phone_encrypted = coalesce(public.sports_member_private.phone_encrypted, EXCLUDED.phone_encrypted),
          national_id_encrypted = coalesce(public.sports_member_private.national_id_encrypted, EXCLUDED.national_id_encrypted),
          updated_at = now();
  END IF;

  -- Transfer operational associations. Historical/audit tables deliberately remain attached to
  -- the source record so the original evidence and chronology are not rewritten.
  FOR v_relation IN
    SELECT * FROM (VALUES
      ('sports_athlete_profiles','member_id',true),
      ('sports_coach_profiles','member_id',true),
      ('sports_referee_profiles','member_id',true),
      ('sports_board_membership_terms','member_id',true),
      ('sports_competition_registrations','member_id',true),
      ('sports_honors','member_id',true),
      ('sports_results','member_id',true),
      ('sports_honor_team_members','member_id',true),
      ('sports_member_accounts','member_id',true),
      ('sports_team_assignments','member_id',true),
      ('sports_team_members','member_id',true),
      ('sports_public_inquiries','created_member_id',false),
      ('sports_public_inquiry_decisions','created_member_id',false)
    ) AS rel(table_name,column_name,tenant_scoped)
  LOOP
    IF to_regclass(format('public.%I', v_relation.table_name)) IS NOT NULL THEN
      IF v_relation.tenant_scoped THEN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = $2 AND tenant_id = $3',
          v_relation.table_name, v_relation.column_name, v_relation.column_name)
          USING p_canonical_member_id, p_source_member_id, p_tenant_id;
      ELSE
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = $2',
          v_relation.table_name, v_relation.column_name, v_relation.column_name)
          USING p_canonical_member_id, p_source_member_id;
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.sports_member_record_merges
    (tenant_id,source_member_id,canonical_member_id,actor_id,identity_match_method,reason)
  VALUES
    (p_tenant_id,p_source_member_id,p_canonical_member_id,auth.uid(),'verified_national_id',v_reason);

  UPDATE public.sports_members
  SET merged_into_member_id = p_canonical_member_id,
      merged_at = now(),
      merged_by = auth.uid()
  WHERE id = p_source_member_id AND tenant_id = p_tenant_id;

  RETURN jsonb_build_object(
    'merged', true,
    'source_member_id', p_source_member_id,
    'canonical_member_id', p_canonical_member_id,
    'audit_recorded', true,
    'source_record_retained', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_iranian_national_id(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.find_sports_member_duplicate_candidates(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.merge_sports_member_records(uuid,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_iranian_national_id(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.find_sports_member_duplicate_candidates(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_sports_member_records(uuid,uuid,uuid,text) TO authenticated;

COMMIT;
