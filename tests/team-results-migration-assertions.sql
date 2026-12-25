-- Structural assertions executed only against the disposable PostgreSQL
-- database created by .github/workflows/migration-replay.yml.
DO $$
DECLARE
  v_table text;
  v_expected_tables text[] := ARRAY[
    'sports_teams',
    'sports_team_assignments',
    'sports_team_assignment_audit',
    'sports_team_members',
    'sports_team_member_audit'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_expected_tables LOOP
    IF to_regclass(format('public.%I',v_table)) IS NULL THEN
      RAISE EXCEPTION 'required shared team table is missing: %',v_table;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=v_table
        AND c.relrowsecurity AND c.relforcerowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS is not enabled and forced for %',v_table;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results'
      AND column_name='member_id' AND is_nullable='YES'
  ) THEN RAISE EXCEPTION 'sports_results.member_id must be nullable for team entries'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results'
      AND column_name='team_id' AND data_type='uuid'
  ) THEN RAISE EXCEPTION 'sports_results.team_id uuid column is missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.sports_results'::regclass
      AND conname='sports_results_exactly_one_participant_check'
      AND contype='c' AND convalidated
  ) THEN RAISE EXCEPTION 'exactly-one participant constraint is missing or unvalidated'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.sports_results'::regclass
      AND conname='sports_results_team_tenant_fk'
      AND contype='f' AND confdeltype='r' AND convalidated
  ) THEN RAISE EXCEPTION 'tenant-scoped team FK with RESTRICT delete behavior is missing'; END IF;

  IF NOT has_column_privilege('authenticated','public.sports_results','team_id','SELECT')
     OR NOT has_column_privilege('authenticated','public.sports_results','team_id','INSERT')
     OR NOT has_column_privilege('authenticated','public.sports_results','team_id','UPDATE') THEN
    RAISE EXCEPTION 'authenticated role is missing required team_id column grants';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_team_members'::regclass
      AND tgname='sports_team_member_guard' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'team roster overlap/identity guard trigger is missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_results'::regclass
      AND tgname='sports_results_team_sport_guard' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'team/event sport compatibility trigger is missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_team_members'::regclass
      AND tgname='sports_team_member_audit' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'team roster audit trigger is missing'; END IF;
END;
$$;
