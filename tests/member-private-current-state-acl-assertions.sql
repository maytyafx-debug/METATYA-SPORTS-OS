-- CURRENT-STATE CHARACTERIZATION ONLY.
-- Run after the existing member-private migrations in a disposable PostgreSQL 17 database.
-- This file is read-only: it performs catalog assertions and does not change ACLs, policies, data, or schema.
-- It intentionally records the compatibility state before the future application cutover.

\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_rel oid := to_regclass('public.sports_member_private');
  v_rls boolean;
  v_force boolean;
  v_select_policy_count integer;
  v_policy_qual text;
  v_role text;
  v_specialist_rpc text;
BEGIN
  IF v_rel IS NULL THEN
    RAISE EXCEPTION 'legacy relation public.sports_member_private is missing';
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force
  FROM pg_class c WHERE c.oid = v_rel;

  IF NOT v_rls OR NOT v_force THEN
    RAISE EXCEPTION 'legacy table must have both ENABLE and FORCE ROW LEVEL SECURITY';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
    WHERE table_schema='public' AND table_name='sports_member_private'
      AND grantee='authenticated' AND privilege_type='SELECT'
  ) THEN
    RAISE EXCEPTION 'information_schema does not report authenticated legacy SELECT grant';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
    WHERE table_schema='public' AND table_name='sports_member_private'
      AND grantee IN ('anon','service_role')
  ) THEN
    RAISE EXCEPTION 'information_schema reports unexpected anon/service_role legacy grants';
  END IF;

  IF NOT has_table_privilege('authenticated', v_rel, 'SELECT') THEN
    RAISE EXCEPTION 'expected current compatibility SELECT grant for authenticated';
  END IF;
  IF has_table_privilege('anon', v_rel, 'SELECT')
     OR has_table_privilege('service_role', v_rel, 'SELECT') THEN
    RAISE EXCEPTION 'anon/service_role must not have legacy table SELECT';
  END IF;

  IF has_column_privilege('authenticated', 'public.sports_members', 'phone', 'SELECT')
     OR has_column_privilege('authenticated', 'public.sports_members', 'birth_date', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated unexpectedly retains private plaintext access on general member directory';
  END IF;

  IF NOT has_column_privilege('authenticated', v_rel, 'phone', 'SELECT')
     OR NOT has_column_privilege('authenticated', v_rel, 'birth_date', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated compatibility access to legacy plaintext columns was not found';
  END IF;
  IF has_column_privilege('anon', v_rel, 'phone', 'SELECT')
     OR has_column_privilege('anon', v_rel, 'birth_date', 'SELECT')
     OR has_column_privilege('service_role', v_rel, 'phone', 'SELECT')
     OR has_column_privilege('service_role', v_rel, 'birth_date', 'SELECT') THEN
    RAISE EXCEPTION 'anon/service_role unexpectedly has legacy plaintext column SELECT';
  END IF;

  SELECT count(*)::integer, min(p.qual)
    INTO v_select_policy_count, v_policy_qual
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'sports_member_private'
    AND p.cmd IN ('SELECT','ALL')
    AND (p.roles @> ARRAY['authenticated'::name] OR p.roles @> ARRAY['public'::name]);

  IF v_select_policy_count <> 1 THEN
    RAISE EXCEPTION 'expected exactly one applicable SELECT policy on legacy table; found %', v_select_policy_count;
  END IF;
  IF v_policy_qual IS NULL
     OR position('has_active_tenant_role' in v_policy_qual) = 0
     OR position('owner' in v_policy_qual) = 0
     OR position('admin' in v_policy_qual) = 0 THEN
    RAISE EXCEPTION 'legacy SELECT policy is not visibly constrained to active tenant owner/admin';
  END IF;

  IF (SELECT count(*) FROM pg_policies p
      WHERE p.schemaname='public' AND p.tablename='sports_member_private'
        AND p.roles @> ARRAY['authenticated'::name]
        AND p.cmd IN ('SELECT','INSERT','UPDATE','DELETE')) <> 4
     OR EXISTS (
       SELECT 1 FROM pg_policies p
       WHERE p.schemaname='public' AND p.tablename='sports_member_private'
         AND p.roles @> ARRAY['authenticated'::name]
         AND p.cmd IN ('SELECT','INSERT','UPDATE','DELETE')
         AND position('has_active_tenant_role' in coalesce(p.qual,'') || coalesce(p.with_check,'')) = 0
     ) THEN
    RAISE EXCEPTION 'legacy DML policies are missing or not tenant-role guarded';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    WHERE t.tgrelid = v_rel
      AND NOT t.tgisinternal
      AND t.tgname = 'sports_member_private_audit_history'
      AND (t.tgtype & 1) = 1
  ) THEN
    RAISE EXCEPTION 'expected legacy private-table audit trigger is missing';
  END IF;

  -- The athlete profile currently retains plaintext copies under an admin-only RLS policy.
  IF to_regclass('public.sports_athlete_profiles') IS NULL THEN
    RAISE EXCEPTION 'sports_athlete_profiles is missing';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.sports_athlete_profiles', 'phone', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.sports_athlete_profiles', 'birth_date', 'SELECT') THEN
    RAISE EXCEPTION 'expected current authenticated plaintext column grants on athlete profiles';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.sports_athlete_profiles'::regclass) THEN
    RAISE EXCEPTION 'athlete profile RLS is not enabled';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname='public' AND p.tablename='sports_athlete_profiles'
      AND p.cmd='ALL' AND p.roles @> ARRAY['authenticated'::name]
      AND position('owner' in coalesce(p.qual,'')) > 0
      AND position('admin' in coalesce(p.qual,'')) > 0
  ) THEN
    RAISE EXCEPTION 'athlete profile policy is not visibly owner/admin scoped';
  END IF;

  v_specialist_rpc := pg_get_functiondef(
    'public.create_sports_specialist(uuid,text,text,text,text,jsonb)'::regprocedure
  );
  IF position('insert into public.sports_members' in lower(v_specialist_rpc)) = 0
     OR position('phone' in lower(v_specialist_rpc)) = 0
     OR has_column_privilege('authenticated', 'public.sports_members', 'phone', 'INSERT') THEN
    RAISE EXCEPTION 'specialist creation RPC contract does not match the restricted phone column ACL';
  END IF;

  IF to_regclass('private.sports_member_private') IS NOT NULL THEN
    FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(v_role, 'private.sports_member_private', 'SELECT')
         OR has_table_privilege(v_role, 'private.sports_member_private', 'INSERT')
         OR has_table_privilege(v_role, 'private.sports_member_private', 'UPDATE')
         OR has_table_privilege(v_role, 'private.sports_member_private', 'DELETE')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'encrypted_payload', 'SELECT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'nonce', 'SELECT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'auth_tag', 'SELECT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'key_version', 'SELECT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'encryption_algorithm', 'SELECT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'encrypted_payload', 'INSERT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'nonce', 'INSERT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'auth_tag', 'INSERT')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'encrypted_payload', 'UPDATE')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'nonce', 'UPDATE')
         OR has_column_privilege(v_role, 'private.sports_member_private', 'auth_tag', 'UPDATE') THEN
        RAISE EXCEPTION '% has direct privilege on encrypted sidecar', v_role;
      END IF;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'encrypted sidecar private.sports_member_private is missing';
  END IF;
END;
$assert$;

-- Expected characterization:
-- authenticated: legacy SELECT remains possible but RLS limits rows to active owner/admin in the same tenant.
-- anon/service_role: no legacy SELECT.
-- all API roles: no direct table access to the encrypted sidecar.
