\set ON_ERROR_STOP on
-- Integration coverage for atomic specialist creation. All fixtures roll back.
BEGIN;

INSERT INTO auth.users (id) VALUES
 ('21000000-0000-4000-8000-000000000001'),
 ('21000000-0000-4000-8000-000000000002'),
 ('21000000-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenants (id,name,slug,status) VALUES
 ('31000000-0000-4000-8000-000000000001','Specialist Tenant A','specialist-tenant-a','active'),
 ('31000000-0000-4000-8000-000000000002','Specialist Tenant B','specialist-tenant-b','active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenant_memberships (tenant_id,user_id,role,status) VALUES
 ('31000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000001','admin','active'),
 ('31000000-0000-4000-8000-000000000002','21000000-0000-4000-8000-000000000002','admin','active'),
 ('31000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000003','coach','active')
ON CONFLICT (tenant_id,user_id) DO UPDATE SET role=excluded.role,status=excluded.status;

SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_created record;
BEGIN
  SELECT * INTO v_created
  FROM public.create_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000001',
    '31000000-0000-4000-8000-000000000001',
    'athlete',
    'Atomic Specialist Athlete',
    'volleyball',
    '{"code":"ATH-001","gender":"unspecified","county":"Ilam","status":"active"}'::jsonb,
    decode('aabbccdd','hex'),
    decode(repeat('11',12),'hex'),
    decode(repeat('22',16),'hex'),
    1,
    'AES-256-GCM'
  );

  IF v_created.member_id <> '41000000-0000-4000-8000-000000000001'
     OR v_created.profile_id IS NULL OR v_created.profile_type <> 'athlete' THEN
    RAISE EXCEPTION 'atomic specialist RPC returned unexpected identifiers';
  END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members
    WHERE id='41000000-0000-4000-8000-000000000001'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND full_name='Atomic Specialist Athlete'
  ) THEN
    RAISE EXCEPTION 'member directory row was not created';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_athlete_profiles
    WHERE member_id='41000000-0000-4000-8000-000000000001'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND athlete_code='ATH-001'
      AND phone IS NULL AND birth_date IS NULL
  ) THEN
    RAISE EXCEPTION 'athlete profile missing or contains plaintext private fields';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM private.sports_member_private
    WHERE member_id='41000000-0000-4000-8000-000000000001'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND encrypted_payload=decode('aabbccdd','hex')
      AND octet_length(nonce)=12 AND octet_length(auth_tag)=16
      AND key_version=1 AND encryption_algorithm='AES-256-GCM'
  ) THEN
    RAISE EXCEPTION 'encrypted private sidecar was not created atomically';
  END IF;
END;
$$;

-- A coach cannot create a specialist even when supplying a valid envelope.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.create_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000002',
      '31000000-0000-4000-8000-000000000001',
      'athlete','Forbidden Coach Create','volleyball','{}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('33',12),'hex'),
      decode(repeat('44',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'coach specialist creation unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- A tenant-A admin cannot create into tenant B.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.create_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000003',
      '31000000-0000-4000-8000-000000000002',
      'athlete','Cross Tenant Create','volleyball','{}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('55',12),'hex'),
      decode(repeat('66',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'cross-tenant specialist creation unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

-- The legacy plaintext-phone RPC must no longer be executable by authenticated.
DO $$
BEGIN
  IF has_function_privilege(
    'authenticated',
    'public.create_sports_specialist(uuid,text,text,text,text,jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'legacy plaintext specialist RPC remains executable';
  END IF;
END;
$$;
RESET ROLE;


-- Update the just-created athlete profile and replace its encrypted envelope atomically.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_updated record;
BEGIN
  SELECT * INTO v_updated
  FROM public.update_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000001',
    '31000000-0000-4000-8000-000000000001',
    'athlete',
    'Updated Atomic Specialist',
    'basketball',
    '{"code":"ATH-002","gender":"unspecified","county":"Ilam County","status":"active"}'::jsonb,
    decode('bbccddee','hex'),
    decode(repeat('77',12),'hex'),
    decode(repeat('88',16),'hex'),
    1,
    'AES-256-GCM'
  );
  IF v_updated.member_id <> '41000000-0000-4000-8000-000000000001'
     OR v_updated.profile_id IS NULL OR v_updated.profile_type <> 'athlete' THEN
    RAISE EXCEPTION 'atomic specialist update returned unexpected identifiers';
  END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members
    WHERE id='41000000-0000-4000-8000-000000000001'
      AND full_name='Updated Atomic Specialist'
      AND sport_type='basketball'
  ) THEN
    RAISE EXCEPTION 'member directory fields were not updated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_athlete_profiles
    WHERE member_id='41000000-0000-4000-8000-000000000001'
      AND athlete_code='ATH-002' AND county='Ilam County'
      AND phone IS NULL AND birth_date IS NULL
  ) THEN
    RAISE EXCEPTION 'athlete profile fields were not updated safely';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM private.sports_member_private
    WHERE member_id='41000000-0000-4000-8000-000000000001'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND encrypted_payload=decode('bbccddee','hex')
      AND octet_length(nonce)=12 AND octet_length(auth_tag)=16
  ) THEN
    RAISE EXCEPTION 'encrypted sidecar was not replaced during update';
  END IF;
END;
$$;


-- Coach and referee updates must modify their existing profile rows, not INSERT duplicates.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $specialist_updates$
DECLARE
  v_coach_created record;
  v_coach_updated record;
  v_referee_created record;
  v_referee_updated record;
BEGIN
  SELECT * INTO v_coach_created
  FROM public.create_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000011',
    '31000000-0000-4000-8000-000000000001',
    'coach','Atomic Coach Before Update','volleyball',
    '{"code":"COACH-001","specialty":"youth","grade":"2","valid_until":"2027-12-31","status":"active"}'::jsonb,
    decode('aabbccdd','hex'),decode(repeat('31',12),'hex'),
    decode(repeat('41',16),'hex'),1,'AES-256-GCM'
  );

  SELECT * INTO v_referee_created
  FROM public.create_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000012',
    '31000000-0000-4000-8000-000000000001',
    'referee','Atomic Referee Before Update','volleyball',
    '{"code":"REF-001","grade":"2","permitted_sports":["volleyball"],"valid_until":"2027-12-31","status":"active"}'::jsonb,
    decode('aabbccdd','hex'),decode(repeat('32',12),'hex'),
    decode(repeat('42',16),'hex'),1,'AES-256-GCM'
  );

  SELECT * INTO v_coach_updated
  FROM public.update_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000011',
    '31000000-0000-4000-8000-000000000001',
    'coach','Atomic Coach After Update','volleyball',
    '{"code":"COACH-002","specialty":"senior","grade":"1","valid_until":"2028-12-31","status":"active"}'::jsonb,
    decode('bbccddee','hex'),decode(repeat('51',12),'hex'),
    decode(repeat('61',16),'hex'),1,'AES-256-GCM'
  );

  SELECT * INTO v_referee_updated
  FROM public.update_sports_specialist_encrypted(
    '41000000-0000-4000-8000-000000000012',
    '31000000-0000-4000-8000-000000000001',
    'referee','Atomic Referee After Update','volleyball',
    '{"code":"REF-002","grade":"1","permitted_sports":["volleyball","basketball"],"valid_until":"2028-12-31","status":"active"}'::jsonb,
    decode('ccddeeff','hex'),decode(repeat('52',12),'hex'),
    decode(repeat('62',16),'hex'),1,'AES-256-GCM'
  );

  IF v_coach_updated.member_id <> v_coach_created.member_id
     OR v_coach_updated.profile_id <> v_coach_created.profile_id
     OR v_coach_updated.profile_type <> 'coach' THEN
    RAISE EXCEPTION 'coach update did not preserve the existing profile row';
  END IF;
  IF v_referee_updated.member_id <> v_referee_created.member_id
     OR v_referee_updated.profile_id <> v_referee_created.profile_id
     OR v_referee_updated.profile_type <> 'referee' THEN
    RAISE EXCEPTION 'referee update did not preserve the existing profile row';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_coach_profiles
    WHERE member_id='41000000-0000-4000-8000-000000000011'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND coach_code='COACH-002' AND specialty='senior'
      AND coaching_grade='1' AND certificate_valid_until='2028-12-31'
  ) THEN
    RAISE EXCEPTION 'coach profile fields were not updated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_referee_profiles
    WHERE member_id='41000000-0000-4000-8000-000000000012'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND referee_code='REF-002' AND referee_grade='1'
      AND permitted_sports=ARRAY['volleyball','basketball']::text[]
      AND card_valid_until='2028-12-31'
  ) THEN
    RAISE EXCEPTION 'referee profile fields were not updated';
  END IF;

  IF (SELECT count(*) FROM public.sports_coach_profiles
      WHERE member_id='41000000-0000-4000-8000-000000000011'
        AND tenant_id='31000000-0000-4000-8000-000000000001') <> 1
     OR (SELECT count(*) FROM public.sports_referee_profiles
      WHERE member_id='41000000-0000-4000-8000-000000000012'
        AND tenant_id='31000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'specialist update created a duplicate profile row';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM private.sports_member_private
    WHERE member_id='41000000-0000-4000-8000-000000000011'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND encrypted_payload=decode('bbccddee','hex')
      AND nonce=decode(repeat('51',12),'hex')
      AND auth_tag=decode(repeat('61',16),'hex')
  ) THEN
    RAISE EXCEPTION 'coach encrypted envelope was not replaced';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM private.sports_member_private
    WHERE member_id='41000000-0000-4000-8000-000000000012'
      AND tenant_id='31000000-0000-4000-8000-000000000001'
      AND encrypted_payload=decode('ccddeeff','hex')
      AND nonce=decode(repeat('52',12),'hex')
      AND auth_tag=decode(repeat('62',16),'hex')
  ) THEN
    RAISE EXCEPTION 'referee encrypted envelope was not replaced';
  END IF;
END;
$specialist_updates$;
RESET ROLE;

-- A member's specialist type cannot be changed by calling a different profile branch.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $specialist_type_mismatch$
BEGIN
  BEGIN
    PERFORM * FROM public.update_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000011',
      '31000000-0000-4000-8000-000000000001',
      'referee','Type Mismatch Must Roll Back','volleyball',
      '{"code":"TYPE-X","grade":"1","permitted_sports":["volleyball"],"status":"active"}'::jsonb,
      decode('dd001122','hex'),decode(repeat('71',12),'hex'),
      decode(repeat('72',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'specialist type mismatch unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    NULL;
  END;
END;
$specialist_type_mismatch$;
RESET ROLE;

DO $type_mismatch_rollback$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members
    WHERE id='41000000-0000-4000-8000-000000000011'
      AND full_name='Atomic Coach After Update'
  ) THEN
    RAISE EXCEPTION 'type mismatch did not roll back member directory changes';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sports_referee_profiles
    WHERE member_id='41000000-0000-4000-8000-000000000011'
  ) THEN
    RAISE EXCEPTION 'type mismatch created a referee profile';
  END IF;
END;
$type_mismatch_rollback$;

-- Direct authenticated RPC calls must not bypass API-layer profile validation.
-- These checks deliberately call the SECURITY DEFINER boundary as authenticated.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $assert$
BEGIN
  BEGIN
    PERFORM * FROM public.create_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000004',
      '31000000-0000-4000-8000-000000000001',
      'athlete','Invalid Gender Athlete','volleyball',
      '{"gender":"other","status":"active"}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('11',12),'hex'),
      decode(repeat('22',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid athlete gender unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.create_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000005',
      '31000000-0000-4000-8000-000000000001',
      'referee','Invalid Referee Sports','volleyball',
      '{"permitted_sports":["   "],"status":"active"}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('11',12),'hex'),
      decode(repeat('22',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid referee permitted_sports unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.create_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000006',
      '31000000-0000-4000-8000-000000000001',
      'coach','Invalid Coach Date','volleyball',
      '{"valid_until":"2026-02-30","status":"active"}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('11',12),'hex'),
      decode(repeat('22',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid coach calendar date unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22008' THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.update_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000001',
      'referee','Invalid Referee Date Update','volleyball',
      '{"valid_until":"2026-02-30","status":"active"}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('11',12),'hex'),
      decode(repeat('22',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid referee calendar date unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22008' THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.update_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000001',
      'athlete','Invalid Status Update','volleyball',
      '{"code":"ATH-X","status":"unknown"}'::jsonb,
      decode('aabbccdd','hex'),decode(repeat('11',12),'hex'),
      decode(repeat('22',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid specialist status unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
END;
$assert$;
RESET ROLE;

-- A coach cannot update an existing specialist even with a valid encrypted envelope.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.update_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000001',
      'athlete','Coach Must Not Update','volleyball','{"code":"BAD"}'::jsonb,
      decode('ccddeeaa','hex'),decode(repeat('99',12),'hex'),
      decode(repeat('aa',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'coach specialist update unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- Tenant-A admin cannot update a member belonging to tenant B.
SELECT set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.update_sports_specialist_encrypted(
      '41000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000002',
      'athlete','Cross Tenant Update','volleyball','{"code":"BAD"}'::jsonb,
      decode('ddeeaabb','hex'),decode(repeat('bb',12),'hex'),
      decode(repeat('cc',16),'hex'),1,'AES-256-GCM'
    );
    RAISE EXCEPTION 'cross-tenant specialist update unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

ROLLBACK;
