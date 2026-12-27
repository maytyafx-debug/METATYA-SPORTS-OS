\set ON_ERROR_STOP on

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'sports_results',
    'sports_honors'
  ];
  v_fk text;
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN
      RAISE EXCEPTION 'canonical member-linked table is missing: %', v_table;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=v_table AND column_name='member_id'
    ) OR NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=v_table AND column_name='tenant_id'
    ) THEN
      RAISE EXCEPTION 'member_id/tenant_id relation columns are missing on %', v_table;
    END IF;
  END LOOP;

  FOREACH v_fk IN ARRAY ARRAY[
    'sports_results_member_tenant_fk',
    'sports_honors_member_tenant_fk'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname=v_fk AND contype='f' AND convalidated
    ) THEN
      RAISE EXCEPTION 'tenant-safe foreign key is missing or unvalidated: %', v_fk;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='sports_results_member_tenant_idx'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='sports_honors_member_tenant_idx'
  ) THEN
    RAISE EXCEPTION 'member directory lookup indexes are missing';
  END IF;

  -- Specialist profile migrations are present in the live database but their
  -- historical source migration is absent from this repository's replay chain.
  -- Verify their links when replay fixtures provide them; never create parallel tables here.
  IF to_regclass('public.sports_coach_profiles') IS NOT NULL THEN
    IF NOT has_column_privilege('authenticated','public.sports_coach_profiles','member_id','SELECT')
       OR NOT has_column_privilege('authenticated','public.sports_coach_profiles','member_id','INSERT')
       OR NOT has_column_privilege('authenticated','public.sports_coach_profiles','member_id','UPDATE') THEN
      RAISE EXCEPTION 'coach profile member link privileges are missing';
    END IF;
  END IF;
  IF to_regclass('public.sports_referee_profiles') IS NOT NULL THEN
    IF NOT has_column_privilege('authenticated','public.sports_referee_profiles','member_id','SELECT')
       OR NOT has_column_privilege('authenticated','public.sports_referee_profiles','member_id','INSERT')
       OR NOT has_column_privilege('authenticated','public.sports_referee_profiles','member_id','UPDATE')
       OR NOT has_column_privilege('authenticated','public.sports_referee_profiles','permitted_sports','UPDATE') THEN
      RAISE EXCEPTION 'referee profile member link privileges are missing';
    END IF;
  END IF;

  IF to_regclass('public.sports_event_registrations') IS NOT NULL THEN
    RAISE EXCEPTION 'parallel event registration table must not be created; use sports_competition_registrations';
  END IF;
END
$$;

\echo 'Unified member directory relationship assertions passed.'
