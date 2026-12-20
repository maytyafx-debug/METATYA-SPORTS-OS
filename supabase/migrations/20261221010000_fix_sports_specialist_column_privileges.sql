-- Narrow repair for create_sports_specialist column-level privilege failures.
-- Preserve SECURITY INVOKER, tenant ownership checks, existing signature and RLS.
-- Do not read restricted sports_members columns or request row-update privileges.
BEGIN;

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
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_member_id uuid;
  v_profile_id uuid;
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_kind NOT IN ('athlete', 'coach', 'referee') THEN
    RAISE EXCEPTION 'Invalid specialist type';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id
      AND tm.user_id = v_user_id
      AND tm.status = 'active'
      AND tm.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_member_id IS NOT NULL THEN
    -- Explicitly select only the granted identifier; no SELECT * and no FOR UPDATE.
    SELECT sm.id
      INTO v_member_id
    FROM public.sports_members sm
    WHERE sm.id = p_member_id
      AND sm.tenant_id = p_tenant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Member not found in active organization' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    IF p_full_name IS NULL
       OR length(trim(p_full_name)) < 2
       OR length(trim(p_full_name)) > 150 THEN
      RAISE EXCEPTION 'Invalid full name' USING ERRCODE = '22023';
    END IF;

    -- phone is intentionally omitted: authenticated has no INSERT grant on it.
    INSERT INTO public.sports_members (tenant_id, full_name, sport_type)
    VALUES (
      p_tenant_id,
      trim(p_full_name),
      nullif(trim(p_sport_type), '')
    )
    RETURNING id INTO v_member_id;
  END IF;

  IF p_kind = 'athlete' THEN
    INSERT INTO public.sports_athlete_profiles
      (tenant_id, member_id, athlete_code, gender, county, membership_status)
    VALUES (
      p_tenant_id,
      v_member_id,
      nullif(trim(p_profile->>'code'), ''),
      nullif(p_profile->>'gender', ''),
      nullif(trim(p_profile->>'county'), ''),
      coalesce(nullif(p_profile->>'status', ''), 'active')
    )
    RETURNING id INTO v_profile_id;
  ELSIF p_kind = 'coach' THEN
    INSERT INTO public.sports_coach_profiles
      (tenant_id, member_id, coach_code, specialty, coaching_grade, certificate_valid_until, professional_status)
    VALUES (
      p_tenant_id,
      v_member_id,
      nullif(trim(p_profile->>'code'), ''),
      nullif(trim(p_profile->>'specialty'), ''),
      nullif(trim(p_profile->>'grade'), ''),
      nullif(p_profile->>'valid_until', '')::date,
      coalesce(nullif(p_profile->>'status', ''), 'active')
    )
    RETURNING id INTO v_profile_id;
  ELSE
    INSERT INTO public.sports_referee_profiles
      (tenant_id, member_id, referee_code, referee_grade, permitted_sports, card_valid_until, activity_status)
    VALUES (
      p_tenant_id,
      v_member_id,
      nullif(trim(p_profile->>'code'), ''),
      nullif(trim(p_profile->>'grade'), ''),
      coalesce(
        array(
          SELECT jsonb_array_elements_text(
            coalesce(p_profile->'permitted_sports', '[]'::jsonb)
          )
        ),
        '{}'
      ),
      nullif(p_profile->>'valid_until', '')::date,
      coalesce(nullif(p_profile->>'status', ''), 'active')
    )
    RETURNING id INTO v_profile_id;
  END IF;

  RETURN v_profile_id;
END;
$function$;

COMMIT;
