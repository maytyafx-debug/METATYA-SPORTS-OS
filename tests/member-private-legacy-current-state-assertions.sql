\set ON_ERROR_STOP on
-- CURRENT-STATE CHARACTERIZATION ONLY.
-- Run after migrations through 20261128150000 on a disposable PostgreSQL 17 database.
-- This records the intentionally temporary legacy compatibility contract; it does
-- NOT authorize or perform the future legacy-table cutover.

DO $$
DECLARE
  v_rls boolean;
  v_force_rls boolean;
  v_policy_count integer;
BEGIN
  IF to_regclass('public.sports_member_private') IS NULL THEN
    RAISE EXCEPTION 'legacy public.sports_member_private relation is missing';
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force_rls
  FROM pg_class c
  WHERE c.oid='public.sports_member_private'::regclass;

  IF NOT v_rls OR NOT v_force_rls THEN
    RAISE EXCEPTION 'legacy member-private table must currently retain ENABLE and FORCE RLS';
  END IF;

  -- Authenticated still has compatibility CRUD grants; RLS is the tenant boundary.
  IF NOT has_table_privilege('authenticated','public.sports_member_private','SELECT')
     OR NOT has_table_privilege('authenticated','public.sports_member_private','INSERT')
     OR NOT has_table_privilege('authenticated','public.sports_member_private','UPDATE')
     OR NOT has_table_privilege('authenticated','public.sports_member_private','DELETE') THEN
    RAISE EXCEPTION 'current legacy compatibility ACL changed: authenticated CRUD is expected until cutover';
  END IF;

  IF has_table_privilege('anon','public.sports_member_private','SELECT')
     OR has_table_privilege('anon','public.sports_member_private','INSERT')
     OR has_table_privilege('anon','public.sports_member_private','UPDATE')
     OR has_table_privilege('anon','public.sports_member_private','DELETE')
     OR has_table_privilege('service_role','public.sports_member_private','SELECT')
     OR has_table_privilege('service_role','public.sports_member_private','INSERT')
     OR has_table_privilege('service_role','public.sports_member_private','UPDATE')
     OR has_table_privilege('service_role','public.sports_member_private','DELETE') THEN
    RAISE EXCEPTION 'anon or service_role unexpectedly retains legacy member-private table privileges';
  END IF;

  -- Ensure neither PUBLIC nor the API roles have direct column ACLs that
  -- could survive an eventual table-level REVOKE.
  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid='public.sports_member_private'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('anon',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'UPDATE')
      )
  ) THEN
    RAISE EXCEPTION 'anon/service_role has a legacy member-private column privilege';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c,
         LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
    WHERE c.oid='public.sports_member_private'::regclass
      AND x.grantee=0
      AND x.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
  ) THEN
    RAISE EXCEPTION 'PUBLIC has a direct legacy member-private table grant';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a,
         LATERAL aclexplode(coalesce(a.attacl, '{}'::aclitem[])) x
    WHERE a.attrelid='public.sports_member_private'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND x.grantee=0
      AND x.privilege_type IN ('SELECT','INSERT','UPDATE','REFERENCES')
  ) THEN
    RAISE EXCEPTION 'PUBLIC has a direct legacy member-private column grant';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname='public' AND tablename='sports_member_private';

  IF v_policy_count <> 4 THEN
    RAISE EXCEPTION 'expected exactly four current tenant-scoped legacy policies; found %', v_policy_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname='sports_member_private_select_admin'
      AND cmd='SELECT' AND roles=ARRAY['authenticated']::name[]
      AND qual ILIKE '%has_active_tenant_role%'
      AND qual ILIKE '%owner%'
      AND qual ILIKE '%admin%'
  ) THEN
    RAISE EXCEPTION 'legacy SELECT policy is not the expected authenticated owner/admin tenant guard';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname='sports_member_private_insert_admin'
      AND cmd='INSERT' AND roles=ARRAY['authenticated']::name[]
      AND with_check ILIKE '%has_active_tenant_role%'
      AND with_check ILIKE '%owner%'
      AND with_check ILIKE '%admin%'
  ) THEN
    RAISE EXCEPTION 'legacy INSERT policy is not the expected authenticated owner/admin tenant guard';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname='sports_member_private_update_admin'
      AND cmd='UPDATE' AND roles=ARRAY['authenticated']::name[]
      AND qual ILIKE '%has_active_tenant_role%'
      AND with_check ILIKE '%has_active_tenant_role%'
      AND qual ILIKE '%owner%'
      AND qual ILIKE '%admin%'
      AND with_check ILIKE '%owner%'
      AND with_check ILIKE '%admin%'
  ) THEN
    RAISE EXCEPTION 'legacy UPDATE policy is not the expected authenticated owner/admin tenant guard';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname='sports_member_private_delete_owner'
      AND cmd='DELETE' AND roles=ARRAY['authenticated']::name[]
      AND qual ILIKE '%has_active_tenant_role%'
      AND qual ILIKE '%owner%'
  ) THEN
    RAISE EXCEPTION 'legacy DELETE policy is not the expected authenticated owner-only tenant guard';
  END IF;

  -- No permissive policy may broaden access beyond the four known policies.
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname NOT IN (
        'sports_member_private_select_admin',
        'sports_member_private_insert_admin',
        'sports_member_private_update_admin',
        'sports_member_private_delete_owner'
      )
  ) THEN
    RAISE EXCEPTION 'unexpected additional legacy member-private RLS policy exists';
  END IF;

  IF NOT has_function_privilege(
       'authenticated','public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     )
     OR has_function_privilege(
       'anon','public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     )
     OR has_function_privilege(
       'service_role','public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     ) THEN
    RAISE EXCEPTION 'encrypted envelope read RPC ACL is not authenticated-only';
  END IF;
END;
$$;

\echo 'Current-state legacy member-private characterization passed. Legacy authenticated access remains temporary and must be removed at cutover.'
