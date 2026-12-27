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

-- An adult with a valid birth date remains publishable.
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
