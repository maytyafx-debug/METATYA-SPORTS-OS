\set ON_ERROR_STOP on
-- Isolated synthetic fixtures only; never run against a live tenant.
BEGIN;

UPDATE public.sports_member_private
SET birth_date=(current_date-interval '17 years')::date
WHERE tenant_id='10000000-0000-4000-8000-000000000001'
  AND member_id='10000000-0000-4000-8000-000000000030';

INSERT INTO storage.objects(bucket_id,name)
VALUES (
  'sports-media-consent-evidence',
  '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/test-guardian-form.pdf'
);

SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);
SET LOCAL ROLE authenticated;

DO $media_consent_test$
DECLARE
  v_id uuid;
  v_status text;
  v_events integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid='public.sports_member_media_consents'::regclass
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid='public.sports_member_media_consent_events'::regclass
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'media consent tables must force RLS';
  END IF;

  IF has_table_privilege('authenticated','public.sports_member_media_consents','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_media_consents','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_media_consents','DELETE') THEN
    RAISE EXCEPTION 'authenticated users can directly mutate media consent records';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='record_sports_member_media_consent'
      AND p.prosecdef AND has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'secure record media consent RPC permissions are incorrect';
  END IF;

  v_id := public.record_sports_member_media_consent(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000030',
    ARRAY['profile_photo','public_name']::text[],
    'Synthetic Guardian',
    'guardian',
    current_date,
    '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/test-guardian-form.pdf'
  );

  SELECT status INTO v_status FROM public.sports_member_media_consents WHERE id=v_id;
  IF v_status <> 'active' THEN
    RAISE EXCEPTION 'signed media consent was not persisted as active';
  END IF;

  INSERT INTO public.sports_member_public_profiles (
    tenant_id,member_id,consent_status,is_public,
    guardian_consent_required,guardian_consent_confirmed
  ) VALUES (
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000030','approved',true,true,true
  );

  SELECT count(*) INTO v_events FROM public.sports_member_media_consent_events
  WHERE consent_id=v_id AND event_type='consent_recorded';
  IF v_events <> 1 THEN RAISE EXCEPTION 'media consent record event was not appended'; END IF;

  PERFORM public.revoke_sports_member_media_consent(
    '10000000-0000-4000-8000-000000000001',v_id
  );
  SELECT status INTO v_status FROM public.sports_member_media_consents WHERE id=v_id;
  IF v_status <> 'revoked' THEN RAISE EXCEPTION 'media consent revocation was not persisted'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.sports_member_public_profiles
    WHERE tenant_id='10000000-0000-4000-8000-000000000001'
      AND member_id='10000000-0000-4000-8000-000000000030' AND is_public=true
  ) THEN
    RAISE EXCEPTION 'revoking media consent did not stop public profile publication';
  END IF;

  SELECT count(*) INTO v_events FROM public.sports_member_media_consent_events
  WHERE consent_id=v_id AND event_type IN ('consent_recorded','consent_revoked');
  IF v_events <> 2 THEN RAISE EXCEPTION 'media consent audit trail is incomplete'; END IF;
END
$media_consent_test$;

RESET ROLE;
ROLLBACK;
\echo 'Shared signed media consent evidence assertions passed.'
