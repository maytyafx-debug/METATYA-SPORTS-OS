\set ON_ERROR_STOP on

DO $$
DECLARE
  v_function record;
  v_table regclass;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_members'
      AND column_name='merged_into_member_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_members'
      AND column_name='merged_at'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_members'
      AND column_name='merged_by'
  ) THEN
    RAISE EXCEPTION 'canonical member merge metadata columns are missing';
  END IF;

  v_table := to_regclass('public.sports_member_record_merges');
  IF v_table IS NULL OR NOT (
    SELECT relrowsecurity AND relforcerowsecurity
    FROM pg_class WHERE oid=v_table
  ) THEN
    RAISE EXCEPTION 'merge audit table is missing or RLS is not forced';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='sports_members_merged_into_member_tenant_fk'
      AND contype='f' AND convalidated
  ) THEN
    RAISE EXCEPTION 'merged-into reference is not tenant-safe and validated';
  END IF;

  FOR v_function IN
    SELECT p.proname, p.prosecdef,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
      has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public'
      AND p.proname IN (
        'find_sports_member_duplicate_candidates',
        'create_sports_member_record',
        'merge_sports_member_records'
      )
  LOOP
    IF NOT v_function.prosecdef OR NOT v_function.authenticated_can_execute
       OR v_function.anon_can_execute THEN
      RAISE EXCEPTION 'function security/grants are incorrect: %', v_function.proname;
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname IN (
        'is_valid_iranian_national_id','find_sports_member_duplicate_candidates','create_sports_member_record','merge_sports_member_records'
      )) <> 4 THEN
    RAISE EXCEPTION 'one or more shared person registry functions are missing';
  END IF;

  IF NOT public.is_valid_iranian_national_id('1234567891')
     OR public.is_valid_iranian_national_id('1111111111') THEN
    RAISE EXCEPTION 'Iranian national ID checksum validation is incorrect';
  END IF;

  IF public.normalize_sports_person_name('محمد رضایی')
       <> public.normalize_sports_person_name('محمدرضایی')
     OR public.sports_person_name_distance('محمدرضایی','محمذرضایی') <> 1 THEN
    RAISE EXCEPTION 'Persian name normalization or typo matching is incorrect';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname='sports_member_private_identity_unique_national_id'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'database-level national ID uniqueness trigger is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_record_merges'
      AND policyname='sports_member_record_merges_manager_read'
  ) THEN
    RAISE EXCEPTION 'manager-only merge audit read policy is missing';
  END IF;
END
$$;

\echo 'Shared person registry deduplication assertions passed.'
