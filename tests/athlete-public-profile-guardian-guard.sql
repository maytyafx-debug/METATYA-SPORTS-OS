\set ON_ERROR_STOP on
-- The migration replay database contains only synthetic fixtures.
-- Verify that client-controlled guardian flags cannot publish a minor.
BEGIN;

UPDATE public.sports_member_private
SET birth_date = (current_date - interval '17 years')::date
WHERE member_id = '10000000-0000-4000-8000-000000000030';

DO $$
BEGIN
  BEGIN
    INSERT INTO public.sports_member_public_profiles (
      tenant_id, member_id, consent_status, is_public,
      guardian_consent_required, guardian_consent_confirmed
    ) VALUES (
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000030',
      'approved', true, false, false
    );
    RAISE EXCEPTION 'minor profile was published when guardian flags were false';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.sports_member_public_profiles (
      tenant_id, member_id, consent_status, is_public,
      guardian_consent_required, guardian_consent_confirmed
    ) VALUES (
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000030',
      'approved', true, true, true
    );
    RAISE EXCEPTION 'manager-supplied guardian confirmation bypassed minor gate';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$$;

-- A guardian-signed record with the exact profile-photo scope permits a minor profile.
INSERT INTO public.sports_member_media_consents (
  tenant_id, member_id, scopes, signer_name, signer_role, signed_on,
  evidence_path, recorded_by
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  ARRAY['profile_photo','public_name']::text[],
  'Synthetic Guardian', 'guardian', current_date,
  '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/guardian-form.pdf',
  '10000000-0000-4000-8000-000000000010'
);

INSERT INTO public.sports_member_media_consents (
  tenant_id, member_id, scopes, signer_name, signer_role, signed_on,
  evidence_path, recorded_by
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  ARRAY['profile_photo','public_name']::text[],
  'Synthetic Adult Athlete', 'athlete', current_date,
  '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/adult-form.pdf',
  '10000000-0000-4000-8000-000000000010'
);

INSERT INTO public.sports_member_public_profiles (
  tenant_id, member_id, consent_status, is_public,
  guardian_consent_required, guardian_consent_confirmed
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  'approved', true, true, true
);

UPDATE public.sports_member_media_consents
SET status='revoked', revoked_by='10000000-0000-4000-8000-000000000010', revoked_at=now()
WHERE tenant_id='10000000-0000-4000-8000-000000000001'
  AND member_id='10000000-0000-4000-8000-000000000030' AND status='active';
UPDATE public.sports_member_public_profiles
SET is_public=false, consent_status='revoked', guardian_consent_confirmed=false
WHERE tenant_id='10000000-0000-4000-8000-000000000001'
  AND member_id='10000000-0000-4000-8000-000000000030';

-- An adult with a valid birth date remains publishable only with their own signed form.
UPDATE public.sports_member_private
SET birth_date = date '2000-01-01'
WHERE member_id = '10000000-0000-4000-8000-000000000030';

INSERT INTO public.sports_member_public_profiles (
  tenant_id, member_id, consent_status, is_public,
  guardian_consent_required, guardian_consent_confirmed
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  'approved', true, false, false
);

DO $$
DECLARE v_public boolean;
BEGIN
  SELECT is_public INTO v_public
  FROM public.sports_member_public_profiles
  WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
    AND member_id = '10000000-0000-4000-8000-000000000030';
  IF v_public IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'adult profile publication unexpectedly blocked';
  END IF;
END
$$;

ROLLBACK;
\echo 'Minor athlete public profile guardian gate assertions passed.'
