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

  IF to_regclass('public.sports_athlete_profiles') IS NULL
     OR to_regclass('public.sports_coach_profiles') IS NULL
     OR to_regclass('public.sports_referee_profiles') IS NULL
     OR to_regclass('public.sports_specialist_profile_history') IS NULL THEN
    RAISE EXCEPTION 'shared athlete, coach, referee or role-history relation is missing';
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


-- Behavioral checks run only in the isolated migration-replay database.
-- The pre-security seed provides this synthetic tenant and its manager account.
-- Run as the migration-test superuser with a manager JWT claim so the RPC checks
-- auth.uid() while assertions can read the manager-only identity table.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $person_create_test$
DECLARE
  v_result jsonb;
  v_member_id uuid;
  v_national_id text;
  v_phone text;
  v_name text;
  v_change_reason text;
  v_candidate_count integer;
  v_candidate_reason text;
BEGIN
  v_result := public.create_sports_member_record(
    '10000000-0000-4000-8000-000000000001',
    'محمد رضایی','volleyball',NULL,'adult',NULL,NULL,NULL,false
  );
  IF v_result->>'created' <> 'true' THEN
    RAISE EXCEPTION 'new canonical person record was not created';
  END IF;
  v_member_id := (v_result->'member'->>'id')::uuid;

  v_result := public.create_sports_member_record(
    '10000000-0000-4000-8000-000000000001',
    'محمدرضایی','volleyball',NULL,'adult',NULL,NULL,NULL,false
  );
  IF v_result->>'created' <> 'false'
     OR jsonb_array_length(coalesce(v_result->'duplicateCandidates','[]'::jsonb)) < 1 THEN
    RAISE EXCEPTION 'normalized Persian duplicate name was not blocked with selectable candidates';
  END IF;

  PERFORM public.save_sports_member_private_profile(
    v_member_id,'10000000-0000-4000-8000-000000000001',
    '09000000000','تهران','1234567891'
  );
  PERFORM public.save_sports_member_private_profile(
    v_member_id,'10000000-0000-4000-8000-000000000001',
    '09000000001',NULL,NULL
  );

  SELECT national_id INTO v_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND member_id=v_member_id;
  SELECT phone INTO v_phone FROM public.sports_members WHERE id=v_member_id;
  SELECT full_name,change_reason INTO v_name,v_change_reason FROM public.sports_members WHERE id=v_member_id;
  IF v_national_id <> '1234567891' OR v_phone <> '09000000001' OR v_name <> 'محمد رضایی'
     OR char_length(coalesce(v_change_reason,'')) < 5 THEN
    RAISE EXCEPTION 'private profile edit or canonical record retrieval failed';
  END IF;

  SELECT count(*), min(match_reason) INTO v_candidate_count,v_candidate_reason
  FROM public.find_sports_member_duplicate_candidates(
    '10000000-0000-4000-8000-000000000001','محمد رضایی','1234567891'
  );
  IF v_candidate_count <> 1 OR v_candidate_reason <> 'verified_national_id' THEN
    RAISE EXCEPTION 'verified identity lookup did not return the canonical record';
  END IF;
END
$person_create_test$;
RESET ROLE;

INSERT INTO public.sports_members(id,tenant_id,full_name,sport_type,status,birth_date)
VALUES
 ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Synthetic Merge Source','volleyball','inactive','1990-01-01'),
 ('50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Synthetic Canonical Person','volleyball','inactive','1990-01-01');

-- These two matching IDs represent legacy duplicates created before the
-- database-level uniqueness guard existed. The test restores the trigger
-- immediately and exercises the supported audited merge path.
ALTER TABLE public.sports_member_private_identity
  DISABLE TRIGGER sports_member_private_identity_unique_national_id;
INSERT INTO public.sports_member_private_identity
  (tenant_id,member_id,national_id,updated_by)
VALUES
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','9876543210','10000000-0000-4000-8000-000000000010'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','9876543210','10000000-0000-4000-8000-000000000010');
ALTER TABLE public.sports_member_private_identity
  ENABLE TRIGGER sports_member_private_identity_unique_national_id;

INSERT INTO public.sports_member_identity_documents
 (id,tenant_id,member_id,uploaded_by,document_type,storage_path,mime_type,file_size,original_file_name,review_status,reviewed_by,reviewed_at)
VALUES
 ('50000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000010','national_id','10000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000001/source-id.pdf','application/pdf',1234,'source-id.pdf','approved','10000000-0000-4000-8000-000000000010',now()),
 ('50000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000010','national_id','10000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000002/canonical-id.pdf','application/pdf',1234,'canonical-id.pdf','approved','10000000-0000-4000-8000-000000000010',now());

INSERT INTO public.sports_member_private
 (tenant_id,member_id,birth_date)
VALUES
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','1990-01-01');

INSERT INTO public.sports_athlete_profiles(tenant_id,member_id)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');
INSERT INTO public.sports_coach_profiles(tenant_id,member_id)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');
INSERT INTO public.sports_referee_profiles(tenant_id,member_id)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002');

INSERT INTO public.sports_board_positions(id,tenant_id,title,is_active)
VALUES ('50000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000001','Synthetic Secretary',true);
INSERT INTO public.sports_board_membership_terms(tenant_id,member_id,position_id,position_title_snapshot,start_date,created_by)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',
        '50000000-0000-4000-8000-000000000021','Synthetic Secretary','2026-01-01',
        '10000000-0000-4000-8000-000000000010');

INSERT INTO public.sports_honors(tenant_id,member_id,honor_type,title,achievement_year)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','achievement','Synthetic merge honor',2026);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $person_merge_test$
DECLARE
  v_result jsonb;
BEGIN
  v_result := public.merge_sports_member_records(
    '10000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000002',
    'Synthetic verified duplicate records for automated test'
  );
  IF v_result->>'merged' <> 'true' OR v_result->>'source_record_retained' <> 'true' THEN
    RAISE EXCEPTION 'audited merge RPC did not return the expected result';
  END IF;
END
$person_merge_test$;
RESET ROLE;

DO $person_merge_assertions$
DECLARE
  v_merged_into uuid;
  v_canonical_change_reason text;
  v_source_change_reason text;
  v_canonical_national_id text;
  v_source_national_id text;
  v_honor_member uuid;
  v_private_birth_date date;
  v_role_count integer;
  v_audit_count integer;
  v_role_history_count integer;
  v_candidate_count integer;
  v_candidate_id uuid;
BEGIN
  SELECT merged_into_member_id,change_reason INTO v_merged_into,v_source_change_reason
  FROM public.sports_members WHERE id='50000000-0000-4000-8000-000000000001';
  SELECT change_reason INTO v_canonical_change_reason
  FROM public.sports_members WHERE id='50000000-0000-4000-8000-000000000002';
  IF v_merged_into <> '50000000-0000-4000-8000-000000000002'
     OR char_length(coalesce(v_source_change_reason,'')) < 5
     OR char_length(coalesce(v_canonical_change_reason,'')) < 5 THEN
    RAISE EXCEPTION 'source record was not retained with canonical redirect';
  END IF;

  SELECT national_id INTO v_canonical_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND member_id='50000000-0000-4000-8000-000000000002';
  SELECT national_id INTO v_source_national_id
  FROM public.sports_member_private_identity
  WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND member_id='50000000-0000-4000-8000-000000000001';
  IF v_canonical_national_id <> '9876543210' OR v_source_national_id <> '9876543210' THEN
    RAISE EXCEPTION 'verified national ID was not preserved on both source and canonical history';
  END IF;

  SELECT member_id INTO v_honor_member FROM public.sports_honors WHERE title='Synthetic merge honor';
  IF v_honor_member <> '50000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'honor association was not transferred to canonical person';
  END IF;

  SELECT count(*) INTO v_role_count FROM (
    SELECT member_id FROM public.sports_athlete_profiles WHERE member_id='50000000-0000-4000-8000-000000000002'
    UNION ALL SELECT member_id FROM public.sports_coach_profiles WHERE member_id='50000000-0000-4000-8000-000000000002'
    UNION ALL SELECT member_id FROM public.sports_referee_profiles WHERE member_id='50000000-0000-4000-8000-000000000002'
    UNION ALL SELECT member_id FROM public.sports_board_membership_terms WHERE member_id='50000000-0000-4000-8000-000000000002'
  ) roles;
  IF v_role_count <> 4 THEN RAISE EXCEPTION 'athlete, coach, referee and board roles were not retained on the canonical person'; END IF;

  SELECT count(*) INTO v_role_history_count
  FROM public.sports_specialist_profile_history
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND new_data->>'member_id' IN (
      '50000000-0000-4000-8000-000000000001',
      '50000000-0000-4000-8000-000000000002'
    );
  IF v_role_history_count < 5 THEN
    RAISE EXCEPTION 'specialist role history was not preserved for create and canonical transfer';
  END IF;

  SELECT birth_date INTO v_private_birth_date
  FROM public.sports_member_private
  WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND member_id='50000000-0000-4000-8000-000000000002';
  IF v_private_birth_date <> '1990-01-01' THEN
    RAISE EXCEPTION 'missing private values were not copied to the canonical record';
  END IF;

  SELECT count(*) INTO v_audit_count FROM public.sports_member_record_merges
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND source_member_id='50000000-0000-4000-8000-000000000001'
    AND canonical_member_id='50000000-0000-4000-8000-000000000002';
  IF v_audit_count <> 1 THEN RAISE EXCEPTION 'merge audit row was not persisted'; END IF;

  SELECT count(*), (array_agg(member_id))[1] INTO v_candidate_count,v_candidate_id
  FROM public.find_sports_member_duplicate_candidates(
    '10000000-0000-4000-8000-000000000001','Synthetic Canonical Person','9876543210'
  );
  IF v_candidate_count <> 1 OR v_candidate_id <> '50000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'merged source still shadows canonical record in duplicate lookup';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sports_members WHERE id='50000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'source record was deleted';
  END IF;
END
$person_merge_assertions$;

\echo 'Shared person registry deduplication assertions passed.'
