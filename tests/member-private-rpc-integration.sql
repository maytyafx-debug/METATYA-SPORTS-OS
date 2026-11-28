\set ON_ERROR_STOP on
-- Exercise the authenticated RPC with two isolated tenants and verify actor attribution.
-- All fixture rows and encrypted envelopes are rolled back after the assertions.
BEGIN;
INSERT INTO auth.users (id) VALUES
  ('20000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenants (id, name, slug, status) VALUES
  ('30000000-0000-4000-8000-000000000001', 'RPC Tenant A', 'rpc-tenant-a', 'active'),
  ('30000000-0000-4000-8000-000000000002', 'RPC Tenant B', 'rpc-tenant-b', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenant_memberships
  (tenant_id, user_id, role, status)
VALUES
  ('30000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', 'admin', 'active'),
  ('30000000-0000-4000-8000-000000000002',
   '20000000-0000-4000-8000-000000000002', 'admin', 'active')
ON CONFLICT (tenant_id, user_id) DO UPDATE
  SET role = excluded.role, status = excluded.status;

INSERT INTO public.sports_members
  (id, tenant_id, full_name, sport_type, status)
VALUES
  ('40000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000001', 'RPC Member A', 'volleyball', 'active'),
  ('40000000-0000-4000-8000-000000000002',
   '30000000-0000-4000-8000-000000000002', 'RPC Member B', 'volleyball', 'active')
ON CONFLICT (id) DO NOTHING;

SELECT set_config('request.jwt.claim.sub',
  '20000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT public.upsert_sports_member_private_envelope(
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  decode('aabbccdd','hex'), decode(repeat('11',12),'hex'),
  decode(repeat('22',16),'hex'), 1, 'AES-256-GCM'
);
RESET ROLE;

DO $$
DECLARE
  v_history jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM private.sports_member_private
    WHERE tenant_id='30000000-0000-4000-8000-000000000001'
      AND member_id='40000000-0000-4000-8000-000000000001'
      AND encrypted_payload=decode('aabbccdd','hex')
      AND octet_length(nonce)=12
      AND octet_length(auth_tag)=16
      AND key_version=1
      AND encryption_algorithm='AES-256-GCM'
  ) THEN
    RAISE EXCEPTION 'authorized RPC did not persist the expected encrypted envelope';
  END IF;

  SELECT new_data INTO v_history
  FROM public.sports_member_history
  WHERE tenant_id='30000000-0000-4000-8000-000000000001'
    AND member_id='40000000-0000-4000-8000-000000000001'
    AND changed_by='20000000-0000-4000-8000-000000000001'
    AND new_data->>'encrypted_private_record_present'='true'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_history IS NULL
     OR v_history ? 'encrypted_payload'
     OR v_history ? 'nonce'
     OR v_history ? 'auth_tag' THEN
    RAISE EXCEPTION 'encrypted RPC audit did not retain actor metadata safely';
  END IF;
END;
$$;

SELECT set_config('request.jwt.claim.sub',
  '20000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.upsert_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001',
      decode('aabbccdd','hex'), decode(repeat('33',12),'hex'),
      decode(repeat('44',16),'hex'), 1, 'AES-256-GCM'
    );
    RAISE EXCEPTION 'cross-tenant encrypted write unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- The same authenticated tenant admin can retrieve the envelope through the
-- public PostgREST RPC; the raw bytes are never selected from the private table.
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_envelope record;
BEGIN
  SELECT * INTO v_envelope
  FROM public.get_sports_member_private_envelope(
    '30000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000001'
  );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'authorized read RPC returned no envelope';
  END IF;
  IF v_envelope.encrypted_payload <> decode('aabbccdd','hex')
     OR octet_length(v_envelope.nonce) <> 12
     OR octet_length(v_envelope.auth_tag) <> 16
     OR v_envelope.key_version <> 1 THEN
    RAISE EXCEPTION 'authorized read RPC returned an unexpected envelope';
  END IF;
END;
$$;
RESET ROLE;

-- A different tenant admin cannot read the first tenant's envelope.
SELECT set_config('request.jwt.claim.sub',
  '20000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.get_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'cross-tenant encrypted read unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- An authorized tenant admin must still be rejected when the member belongs
-- to a different tenant, even when the caller is authorized for the supplied tenant.
SELECT set_config('request.jwt.claim.sub',
  '20000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.upsert_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      decode('aabbccdd','hex'), decode(repeat('55',12),'hex'),
      decode(repeat('66',16),'hex'), 1, 'AES-256-GCM'
    );
    RAISE EXCEPTION 'cross-tenant member reference unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- An active non-admin tenant role must not read or write private envelopes.
INSERT INTO auth.users (id) VALUES
  ('20000000-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.sports_tenant_memberships
  (tenant_id, user_id, role, status)
VALUES
  ('30000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000003', 'coach', 'active')
ON CONFLICT (tenant_id, user_id) DO UPDATE
  SET role = excluded.role, status = excluded.status;

SELECT set_config('request.jwt.claim.sub',
  '20000000-0000-4000-8000-000000000003', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.upsert_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001',
      decode('aabbccdd','hex'), decode(repeat('99',12),'hex'),
      decode(repeat('aa',16),'hex'), 1, 'AES-256-GCM'
    );
    RAISE EXCEPTION 'active coach unexpectedly wrote a private envelope';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.get_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'active coach unexpectedly read a private envelope';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

-- Invalid envelope dimensions must be rejected before persistence.
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.upsert_sports_member_private_envelope(
      '30000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001',
      decode('aabbccdd','hex'), decode(repeat('77',11),'hex'),
      decode(repeat('88',16),'hex'), 1, 'AES-256-GCM'
    );
    RAISE EXCEPTION 'invalid nonce length unexpectedly succeeded';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

ROLLBACK;
