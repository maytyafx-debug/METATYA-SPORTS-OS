\set ON_ERROR_STOP on

DO $$
DECLARE v_default text;
BEGIN
  SELECT column_default INTO v_default FROM information_schema.columns
  WHERE table_schema='public' AND table_name='sports_honors' AND column_name='submission_status';
  IF v_default IS NULL OR v_default NOT ILIKE '%approved%' THEN
    RAISE EXCEPTION 'manager-created honors must default to approved submission state';
  END IF;
  IF NOT has_function_privilege('authenticated','public.get_member_birth_date_for_owner(uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.get_member_birth_date_for_owner(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'owner birth-date lookup grants are incorrect';
  END IF;
  IF NOT has_function_privilege('authenticated','public.review_sports_member_record_change_request(uuid,uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.review_sports_member_record_change_request(uuid,uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'record correction review RPC grants are incorrect';
  END IF;
  IF has_table_privilege('anon','public.sports_member_record_change_requests','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_record_change_requests','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_record_change_requests','DELETE') THEN
    RAISE EXCEPTION 'record correction request grants are too broad';
  END IF;
END $$;

-- Reuse the synthetic athlete/member account created by the identity-document test.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
INSERT INTO public.sports_honors
 (id,tenant_id,member_id,created_by,subject_kind,honor_type,title,achievement_year,
  sport_type,subject_name,recipient_display,consent_status,minor_subject,
  guardian_consent_confirmed,is_public,submission_status)
VALUES
 ('50000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001',
  'person','medal','Synthetic Athlete Submission',2026,'volleyball',
  'Synthetic Identity Doc Athlete',NULL,'pending',true,false,false,'pending');
DO $athlete_honor_owner$ DECLARE own_count integer; other_count integer;
BEGIN
  SELECT count(*) INTO own_count FROM public.sports_honors
  WHERE id='50000000-0000-4000-8000-000000000021';
  SELECT count(*) INTO other_count FROM public.sports_honors
  WHERE tenant_id='10000000-0000-4000-8000-000000000002' AND member_id='40000000-0000-4000-8000-000000000012';
  IF own_count<>1 OR other_count<>0 THEN RAISE EXCEPTION 'athlete honor RLS isolation failed'; END IF;
  BEGIN
    UPDATE public.sports_honors SET submission_status='approved'
    WHERE id='50000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'athlete must not approve own honor submission';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.sports_honors SET is_public=true
    WHERE id='50000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'athlete must not publish own honor submission';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
END $athlete_honor_owner$;

INSERT INTO public.sports_member_record_change_requests
 (id,tenant_id,member_id,created_by,target_type,target_id,field_name,requested_value,reason)
VALUES
 ('50000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001',
  'profile','40000000-0000-4000-8000-000000000011','full_name',
  '{"value":"Synthetic Corrected Athlete"}'::jsonb,'Synthetic profile correction request');
DO $athlete_correction_owner$ DECLARE visible_count integer;
BEGIN
  SELECT count(*) INTO visible_count FROM public.sports_member_record_change_requests
  WHERE id='50000000-0000-4000-8000-000000000031';
  IF visible_count<>1 THEN RAISE EXCEPTION 'athlete cannot read own correction request'; END IF;
  BEGIN
    PERFORM public.review_sports_member_record_change_request(
      '50000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000001','approved',NULL
    );
    RAISE EXCEPTION 'athlete must not approve own correction request';
  EXCEPTION WHEN no_data_found THEN NULL; END;
END $athlete_correction_owner$;
RESET ROLE;

-- A manager can review the submission, but cannot publish it before consent/guardian checks.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
UPDATE public.sports_honors SET submission_status='approved',review_note='synthetic verified'
WHERE id='50000000-0000-4000-8000-000000000021' AND tenant_id='10000000-0000-4000-8000-000000000001';
DO $manager_honor_review$ DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_honor_review_decisions
  WHERE honor_id='50000000-0000-4000-8000-000000000021'
    AND actor_id='10000000-0000-4000-8000-000000000010'
    AND from_status='pending' AND to_status='approved';
  IF n<>1 THEN RAISE EXCEPTION 'honor submission review audit missing'; END IF;
  BEGIN
    UPDATE public.sports_honors SET is_public=true
    WHERE id='50000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'honor cannot publish before consent and guardian approval';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $manager_honor_review$;
UPDATE public.sports_honors
SET consent_status='approved',guardian_consent_confirmed=true,recipient_display='Synthetic Athlete'
WHERE id='50000000-0000-4000-8000-000000000021';
UPDATE public.sports_honors SET is_public=true
WHERE id='50000000-0000-4000-8000-000000000021';
RESET ROLE;

-- Public honor names and images now require the shared signed honors scope.
-- This synthetic member has no verified birth date, so the evidence is guardian-signed.
INSERT INTO storage.objects(bucket_id,name)
VALUES (
  'sports-media-consent-evidence',
  '10000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000011/synthetic-honors-consent.pdf'
);
INSERT INTO public.sports_member_media_consents (
  tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000011',
  ARRAY['honors']::text[],
  'Synthetic Guardian','guardian',current_date,
  '10000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000011/synthetic-honors-consent.pdf',
  '10000000-0000-4000-8000-000000000010'
);

SET ROLE anon;
DO $public_honor_gate$ DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.get_public_sports_honors('synthetic-tenant-one')
  WHERE id='50000000-0000-4000-8000-000000000021';
  IF n<>1 THEN RAISE EXCEPTION 'approved, consented and guardian-cleared honor did not reach public feed'; END IF;
  IF NOT public.can_read_public_sports_honor('50000000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'public honor read guard rejected approved record';
  END IF;
END $public_honor_gate$;
RESET ROLE;

-- Manager approval applies the correction to the canonical member record and audits it.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
SELECT public.review_sports_member_record_change_request(
 '50000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000001','approved','synthetic correction applied'
);
DO $manager_correction_audit$ DECLARE n integer; v_name text;
BEGIN
  SELECT full_name INTO v_name FROM public.sports_members
  WHERE id='40000000-0000-4000-8000-000000000011';
  IF v_name<>'Synthetic Corrected Athlete' THEN RAISE EXCEPTION 'approved profile correction was not applied'; END IF;
  SELECT count(*) INTO n FROM public.sports_member_record_change_decisions
  WHERE request_id='50000000-0000-4000-8000-000000000031'
    AND actor_id='10000000-0000-4000-8000-000000000010'
    AND from_status='pending' AND to_status='approved';
  IF n<>1 THEN RAISE EXCEPTION 'record correction decision audit missing'; END IF;
END $manager_correction_audit$;
RESET ROLE;

\echo 'Athlete honor submission, publication gate and record correction assertions passed.'
