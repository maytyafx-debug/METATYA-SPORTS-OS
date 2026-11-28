-- FUTURE POST-CUTOVER ACCEPTANCE GATE.
-- Run ONLY in a disposable PostgreSQL 17 database after the separately reviewed
-- legacy ACL cutover migration has been applied.
-- This file is intentionally expected to FAIL against the current compatibility state.
-- It is read-only: no grants/revokes, policy changes, DDL, or data mutations are performed.
-- Do NOT add this file to the current migration-replay CI sequence before cutover exists.

\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_legacy oid := to_regclass('public.sports_member_private');
  v_sidecar oid := to_regclass('private.sports_member_private');
  v_upsert regprocedure := to_regprocedure(
    'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)'
  );
  v_get regprocedure := to_regprocedure(
    'public.get_sports_member_private_envelope(uuid,uuid)'
  );
  v_role text;
  v_specialist_rpc text;
BEGIN
  IF v_legacy IS NULL OR v_sidecar IS NULL THEN
    RAISE EXCEPTION 'legacy relation or encrypted sidecar is missing';
  END IF;

  -- Specialist-profile plaintext columns must also be removed from the API-facing ACL.
  IF to_regclass('public.sports_athlete_profiles') IS NULL THEN
    RAISE EXCEPTION 'sports_athlete_profiles is missing';
  END IF;
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_column_privilege(v_role, 'public.sports_athlete_profiles', 'phone', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_athlete_profiles', 'birth_date', 'SELECT') THEN
      RAISE EXCEPTION '% still has direct SELECT on plaintext athlete-profile columns', v_role;
    END IF;
  END LOOP;

  -- The legacy specialist RPC must no longer insert plaintext into sports_members.
  IF to_regprocedure('public.create_sports_specialist(uuid,text,text,text,text,jsonb)') IS NOT NULL THEN
    v_specialist_rpc := lower(pg_get_functiondef(
      'public.create_sports_specialist(uuid,text,text,text,text,jsonb)'::regprocedure
    ));
    IF position('insert into public.sports_members' in v_specialist_rpc) > 0
       AND position('phone' in v_specialist_rpc) > 0 THEN
      RAISE EXCEPTION 'legacy specialist RPC still has a plaintext phone insert contract';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sports_specialist_profile_history h
    WHERE coalesce(h.old_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
       OR coalesce(h.new_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
  ) THEN
    RAISE EXCEPTION 'specialist audit history still contains plaintext private keys';
  END IF;

  -- No API role may directly read the legacy plaintext table or its columns.
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_table_privilege(v_role, v_legacy, 'SELECT') THEN
      RAISE EXCEPTION '% still has direct SELECT on legacy private table', v_role;
    END IF;
    IF has_column_privilege(v_role, v_legacy, 'phone', 'SELECT')
       OR has_column_privilege(v_role, v_legacy, 'birth_date', 'SELECT') THEN
      RAISE EXCEPTION '% still has direct SELECT on legacy plaintext columns', v_role;
    END IF;
  END LOOP;

  -- Direct access to the old plaintext columns on the general member directory is also forbidden.
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_column_privilege(v_role, 'public.sports_members', 'phone', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_members', 'birth_date', 'SELECT') THEN
      RAISE EXCEPTION '% still has direct SELECT on sports_members private columns', v_role;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
    WHERE table_schema='public' AND table_name='sports_member_private'
      AND grantee IN ('anon','authenticated','service_role')
      AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')
  ) THEN
    RAISE EXCEPTION 'information_schema still reports direct API-role grants on legacy table';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
    WHERE table_schema='private' AND table_name='sports_member_private'
      AND grantee IN ('anon','authenticated','service_role')
      AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')
  ) THEN
    RAISE EXCEPTION 'information_schema still reports direct API-role grants on encrypted sidecar';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname='public' AND p.tablename='sports_member_private'
      AND p.cmd IN ('SELECT','ALL')
      AND (p.roles @> ARRAY['authenticated'::name]
           OR p.roles @> ARRAY['anon'::name]
           OR p.roles @> ARRAY['public'::name])
  ) THEN
    RAISE EXCEPTION 'legacy direct-read RLS policy remains after cutover';
  END IF;

  -- PUBLIC grants are represented by grantee OID 0 in ACL catalogs.
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    WHERE c.oid = v_legacy
      AND a.grantee = 0
      AND a.privilege_type = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'PUBLIC still has SELECT on legacy private table';
  END IF;

  -- No API role may bypass the RPC boundary and touch encrypted storage directly.
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_table_privilege(v_role, v_sidecar, 'SELECT')
       OR has_table_privilege(v_role, v_sidecar, 'INSERT')
       OR has_table_privilege(v_role, v_sidecar, 'UPDATE')
       OR has_table_privilege(v_role, v_sidecar, 'DELETE')
       OR has_column_privilege(v_role, v_sidecar, 'encrypted_payload', 'SELECT')
       OR has_column_privilege(v_role, v_sidecar, 'nonce', 'SELECT')
       OR has_column_privilege(v_role, v_sidecar, 'auth_tag', 'SELECT')
       OR has_column_privilege(v_role, v_sidecar, 'key_version', 'SELECT')
       OR has_column_privilege(v_role, v_sidecar, 'encryption_algorithm', 'SELECT')
       OR has_column_privilege(v_role, v_sidecar, 'encrypted_payload', 'INSERT')
       OR has_column_privilege(v_role, v_sidecar, 'nonce', 'INSERT')
       OR has_column_privilege(v_role, v_sidecar, 'auth_tag', 'INSERT')
       OR has_column_privilege(v_role, v_sidecar, 'encrypted_payload', 'UPDATE')
       OR has_column_privilege(v_role, v_sidecar, 'nonce', 'UPDATE')
       OR has_column_privilege(v_role, v_sidecar, 'auth_tag', 'UPDATE') THEN
      RAISE EXCEPTION '% has direct privileges on encrypted sidecar', v_role;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    WHERE c.oid = v_sidecar
      AND a.grantee = 0
      AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')
  ) THEN
    RAISE EXCEPTION 'PUBLIC has direct DML privilege on encrypted sidecar';
  END IF;

  -- RPCs are the only client-facing route: authenticated may execute; anon,
  -- service_role and PUBLIC must not have EXECUTE.
  IF v_upsert IS NULL OR v_get IS NULL THEN
    RAISE EXCEPTION 'authenticated encrypted-envelope RPCs are missing';
  END IF;

  IF NOT has_function_privilege('authenticated', v_upsert, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_get, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated is missing required encrypted-envelope RPC EXECUTE';
  END IF;
  IF has_function_privilege('anon', v_upsert, 'EXECUTE')
     OR has_function_privilege('anon', v_get, 'EXECUTE')
     OR has_function_privilege('service_role', v_upsert, 'EXECUTE')
     OR has_function_privilege('service_role', v_get, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon/service_role unexpectedly has encrypted-envelope RPC EXECUTE';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid IN (v_upsert, v_get)
      AND a.grantee = 0
      AND a.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'PUBLIC retains EXECUTE on encrypted-envelope RPC';
  END IF;

  -- Confirm the private schema itself does not expose sidecar privileges via
  -- a broad API-role grant. Schema USAGE is not table access.
END;
$assert$;

-- RLS catalog state remains defense in depth, but is not a substitute for
-- revoking table/column privileges from every direct API role.
DO $assert$
DECLARE
  v_legacy oid := to_regclass('public.sports_member_private');
  v_sidecar oid := to_regclass('private.sports_member_private');
BEGIN
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=v_legacy) THEN
    RAISE EXCEPTION 'legacy table RLS must remain enabled and forced';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=v_sidecar) THEN
    RAISE EXCEPTION 'encrypted sidecar RLS must remain enabled and forced';
  END IF;
END;
$assert$;
