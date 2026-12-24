\set ON_ERROR_STOP on

DO $$
DECLARE v_public boolean; v_size bigint; v_policies integer;
BEGIN
  SELECT public,file_size_limit INTO v_public,v_size
  FROM storage.buckets WHERE id='sports-member-identity-documents';
  IF v_public IS DISTINCT FROM false OR v_size <> 10485760 THEN
    RAISE EXCEPTION 'member identity document bucket must be private and size-limited';
  END IF;
  SELECT count(*) INTO v_policies FROM pg_policies
  WHERE schemaname='storage' AND tablename='objects'
    AND policyname IN (
      'sports_member_identity_documents_storage_select',
      'sports_member_identity_documents_storage_insert',
      'sports_member_identity_documents_storage_delete_orphan'
    );
  IF v_policies <> 3 THEN RAISE EXCEPTION 'member identity storage policies are incomplete'; END IF;
  IF has_table_privilege('anon','public.sports_member_identity_documents','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_identity_documents','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_identity_documents','DELETE') THEN
    RAISE EXCEPTION 'identity document table grants are too broad';
  END IF;
  IF has_table_privilege('anon','public.sports_member_identity_document_decisions','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_identity_document_decisions','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_identity_document_decisions','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_identity_document_decisions','DELETE') THEN
    RAISE EXCEPTION 'identity document audit grants are too broad';
  END IF;
  IF NOT has_function_privilege('authenticated','public.review_sports_member_identity_document(uuid,uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.review_sports_member_identity_document(uuid,uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'document review RPC grants are incorrect';
  END IF;
END $$;

INSERT INTO auth.users(id) VALUES ('40000000-0000-4000-8000-000000000001');
INSERT INTO auth.users(id) VALUES ('40000000-0000-4000-8000-000000000002');
INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
VALUES
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','member','active'),
 ('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','member','active');
INSERT INTO public.sports_members(id,tenant_id,full_name,sport_type,status)
VALUES
 ('40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','Synthetic Identity Doc Athlete','volleyball','inactive'),
 ('40000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000002','Synthetic Other Tenant Athlete','volleyball','inactive');
INSERT INTO public.sports_member_accounts(tenant_id,member_id,user_id,linked_by)
VALUES
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000010'),
 ('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000020');

INSERT INTO public.sports_member_identity_documents
 (id,tenant_id,member_id,uploaded_by,document_type,storage_path,mime_type,file_size,original_file_name)
VALUES
 ('40000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001','national_id','10000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000011/40000000-0000-4000-8000-000000000021.pdf','application/pdf',1234,'synthetic-id.pdf'),
 ('40000000-0000-4000-8000-000000000022','10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000002','birth_certificate','10000000-0000-4000-8000-000000000002/40000000-0000-4000-8000-000000000012/40000000-0000-4000-8000-000000000022.pdf','application/pdf',1234,'synthetic-birth.pdf');

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
DO $member_docs_owner$ DECLARE own_count integer; other_count integer;
BEGIN
  SELECT count(*) INTO own_count FROM public.sports_member_identity_documents
  WHERE tenant_id='10000000-0000-4000-8000-000000000001';
  SELECT count(*) INTO other_count FROM public.sports_member_identity_documents
  WHERE id='40000000-0000-4000-8000-000000000022';
  IF own_count <> 1 OR other_count <> 0 THEN
    RAISE EXCEPTION 'athlete identity document RLS isolation failed';
  END IF;
  BEGIN
    UPDATE public.sports_member_identity_documents
    SET review_status='approved' WHERE id='40000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'athlete must not review identity documents';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.review_sports_member_identity_document(
      '40000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000001','approved','member forbidden review'
    );
    RAISE EXCEPTION 'athlete must not call manager document review';
  EXCEPTION WHEN no_data_found THEN NULL; END;
END $member_docs_owner$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $member_docs_manager$ DECLARE result jsonb; decision_count integer; visible_count integer;
BEGIN
  BEGIN
    PERFORM public.review_sports_member_identity(
      '40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001',
      'verified','premature verification without approved document',false
    );
    RAISE EXCEPTION 'identity must not be verified before an approved identity document';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  result := public.review_sports_member_identity_document(
    '40000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000001','approved','synthetic document verified'
  );
  IF result->>'review_status' <> 'approved' THEN RAISE EXCEPTION 'manager document review result incorrect'; END IF;
  SELECT count(*) INTO decision_count FROM public.sports_member_identity_document_decisions
  WHERE document_id='40000000-0000-4000-8000-000000000021'
    AND actor_id='10000000-0000-4000-8000-000000000010'
    AND from_status='pending' AND to_status='approved';
  IF decision_count <> 1 THEN RAISE EXCEPTION 'document review audit row missing'; END IF;
  SELECT count(*) INTO visible_count FROM public.sports_member_identity_documents
  WHERE id='40000000-0000-4000-8000-000000000021' AND review_status='approved'
    AND reviewed_by='10000000-0000-4000-8000-000000000010' AND reviewed_at IS NOT NULL;
  IF visible_count <> 1 THEN RAISE EXCEPTION 'manager document review not persisted'; END IF;
  result := public.review_sports_member_identity(
    '40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001',
    'verified','synthetic identity verified',false
  );
  IF result->>'identity_review_status' <> 'verified' OR result->>'activated' <> 'false' THEN
    RAISE EXCEPTION 'approved identity document should allow verification without activation';
  END IF;

  INSERT INTO public.sports_member_private(member_id,tenant_id,birth_date)
  VALUES ('40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','2010-01-01')
  ON CONFLICT (member_id,tenant_id) DO UPDATE SET birth_date=EXCLUDED.birth_date;
  BEGIN
    PERFORM public.review_sports_member_identity(
      '40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001',
      'verified','minor activation without guardian consent',true
    );
    RAISE EXCEPTION 'minor activation must require approved guardian consent';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.review_sports_member_identity_document(
      '40000000-0000-4000-8000-000000000022','10000000-0000-4000-8000-000000000001','approved',NULL
    );
    RAISE EXCEPTION 'cross-tenant document review should be denied';
  EXCEPTION WHEN no_data_found THEN NULL; END;
END $member_docs_manager$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
INSERT INTO public.sports_member_identity_documents
 (id,tenant_id,member_id,uploaded_by,document_type,storage_path,mime_type,file_size,original_file_name)
VALUES
 ('40000000-0000-4000-8000-000000000023','10000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001',
  'guardian_consent','10000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000011/40000000-0000-4000-8000-000000000023.pdf',
  'application/pdf',1234,'synthetic-guardian-consent.pdf');
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $guardian_activation$ DECLARE result jsonb; decision_count integer; member_status text;
BEGIN
  result := public.review_sports_member_identity_document(
    '40000000-0000-4000-8000-000000000023','10000000-0000-4000-8000-000000000001',
    'approved','synthetic guardian consent verified'
  );
  IF result->>'review_status' <> 'approved' THEN RAISE EXCEPTION 'guardian consent review result incorrect'; END IF;
  result := public.review_sports_member_identity(
    '40000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001',
    'verified','synthetic identity and guardian verified',true
  );
  IF result->>'activated' <> 'true' THEN RAISE EXCEPTION 'minor member activation result incorrect'; END IF;
  SELECT status INTO member_status FROM public.sports_members
  WHERE id='40000000-0000-4000-8000-000000000011';
  IF member_status <> 'active' THEN RAISE EXCEPTION 'approved minor member was not activated'; END IF;
  SELECT count(*) INTO decision_count FROM public.sports_member_identity_decisions
  WHERE member_id='40000000-0000-4000-8000-000000000011'
    AND activated=true AND to_review_status='verified';
  IF decision_count <> 1 THEN RAISE EXCEPTION 'minor activation decision audit missing'; END IF;
END $guardian_activation$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
DO $member_docs_history_owner$ DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_member_identity_document_decisions
  WHERE document_id='40000000-0000-4000-8000-000000000021' AND to_status='approved';
  IF n<>1 THEN RAISE EXCEPTION 'athlete cannot read own document review history'; END IF;
END $member_docs_history_owner$;
RESET ROLE;

\echo 'Private member identity document RLS, tenant isolation and audit assertions passed.'

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $member_private_profile_manager$ DECLARE saved jsonb; profile jsonb;
BEGIN
  saved := public.save_sports_member_private_profile(
    '40000000-0000-4000-8000-000000000011',
    '10000000-0000-4000-8000-000000000001',
    '09120000000',
    'شهرستان آزمایشی',
    '0123456789'
  );
  IF saved->>'saved' <> 'true' THEN RAISE EXCEPTION 'manager private profile save did not succeed'; END IF;
  profile := public.get_sports_member_private_profile(
    '40000000-0000-4000-8000-000000000011',
    '10000000-0000-4000-8000-000000000001'
  );
  IF profile->>'phone' <> '09120000000'
     OR profile->>'county' <> 'شهرستان آزمایشی'
     OR profile->>'national_id' <> '0123456789' THEN
    RAISE EXCEPTION 'manager private profile read-back did not match saved values';
  END IF;
END $member_private_profile_manager$;
RESET ROLE;

DO $member_private_profile_acl$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.sports_member_private_identity'::regclass)
     OR NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid='public.sports_member_private_identity'::regclass) THEN
    RAISE EXCEPTION 'private member identity table must enforce RLS';
  END IF;
  IF has_table_privilege('anon','public.sports_member_private_identity','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_private_identity','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_private_identity','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_private_identity','UPDATE') THEN
    RAISE EXCEPTION 'private member identity table grants are too broad';
  END IF;
  IF NOT has_function_privilege('authenticated','public.get_sports_member_private_profile(uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.get_sports_member_private_profile(uuid,uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.save_sports_member_private_profile(uuid,uuid,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.save_sports_member_private_profile(uuid,uuid,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'private member profile RPC grants are incorrect';
  END IF;
END $member_private_profile_acl$;

\echo 'Private member identity document and profile RLS, tenant isolation, and read-back assertions passed.'
