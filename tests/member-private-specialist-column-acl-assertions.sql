-- Read-only ACL assertions for legacy specialist private columns.
-- Run after 20261128195000_specialist_private_column_acl_hardening.sql
-- in a disposable PostgreSQL 17 database. This test performs no mutations.
\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_role text;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF has_column_privilege(v_role, 'public.sports_athlete_profiles', 'phone', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'birth_date', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'membership_number', 'SELECT') THEN
      RAISE EXCEPTION 'role % can directly read legacy athlete private columns', v_role;
    END IF;

    IF has_column_privilege(v_role, 'public.sports_athlete_profiles', 'phone', 'INSERT')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'birth_date', 'INSERT')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'phone', 'UPDATE')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'birth_date', 'UPDATE') THEN
      RAISE EXCEPTION 'role % can directly write legacy athlete private columns', v_role;
    END IF;

    IF has_column_privilege(v_role, 'public.sports_specialist_profile_history', 'old_data', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_specialist_profile_history', 'new_data', 'SELECT') THEN
      RAISE EXCEPTION 'role % can directly read potentially unredacted specialist history', v_role;
    END IF;
  END LOOP;

  IF NOT has_column_privilege(
    'authenticated', 'public.sports_athlete_profiles', 'athlete_code', 'SELECT'
  ) THEN
    RAISE EXCEPTION 'authenticated role lost the safe athlete directory read contract';
  END IF;

  IF NOT has_column_privilege(
    'authenticated', 'public.sports_athlete_profiles', 'membership_status', 'UPDATE'
  ) THEN
    RAISE EXCEPTION 'authenticated role lost the safe athlete profile update contract';
  END IF;
END;
$assert$;
