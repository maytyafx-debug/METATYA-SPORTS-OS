\set ON_ERROR_STOP on
-- FUTURE CUTOVER ACCEPTANCE GATE — DO NOT RUN BEFORE THE DEDICATED CUTOVER MIGRATION.
-- This file intentionally FAILS against the current compatibility state because
-- authenticated still has legacy CRUD grants. Run only after the cutover migration
-- has been reviewed, applied to a disposable PostgreSQL 17 database, and all
-- application callers have moved to the authenticated encrypted-envelope RPCs.
-- Read-only catalog assertions only: no GRANT, REVOKE, DDL, DML, or live DB writes.

DO $$
DECLARE
  v_rls boolean;
  v_force_rls boolean;
BEGIN
  IF to_regclass('public.sports_member_private') IS NULL THEN
    RAISE EXCEPTION 'legacy public.sports_member_private relation is missing';
  END IF;
  IF to_regclass('private.sports_member_private') IS NULL THEN
    RAISE EXCEPTION 'encrypted private sidecar is missing';
  END IF;

  -- Legacy plaintext table: no direct table privileges for any API role.
  IF has_table_privilege('anon','public.sports_member_private','SELECT')
     OR has_table_privilege('anon','public.sports_member_private','INSERT')
     OR has_table_privilege('anon','public.sports_member_private','UPDATE')
     OR has_table_privilege('anon','public.sports_member_private','DELETE')
     OR has_table_privilege('anon','public.sports_member_private','TRUNCATE')
     OR has_table_privilege('anon','public.sports_member_private','REFERENCES')
     OR has_table_privilege('anon','public.sports_member_private','TRIGGER')
     OR has_table_privilege('authenticated','public.sports_member_private','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_private','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_private','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_private','DELETE')
     OR has_table_privilege('authenticated','public.sports_member_private','TRUNCATE')
     OR has_table_privilege('authenticated','public.sports_member_private','REFERENCES')
     OR has_table_privilege('authenticated','public.sports_member_private','TRIGGER')
     OR has_table_privilege('service_role','public.sports_member_private','SELECT')
     OR has_table_privilege('service_role','public.sports_member_private','INSERT')
     OR has_table_privilege('service_role','public.sports_member_private','UPDATE')
     OR has_table_privilege('service_role','public.sports_member_private','DELETE')
     OR has_table_privilege('service_role','public.sports_member_private','TRUNCATE')
     OR has_table_privilege('service_role','public.sports_member_private','REFERENCES')
     OR has_table_privilege('service_role','public.sports_member_private','TRIGGER') THEN
    RAISE EXCEPTION 'post-cutover failure: an API role retains direct legacy member-private table access';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid='public.sports_member_private'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('anon',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('anon',a.attrelid,a.attname,'REFERENCES')
        OR has_column_privilege('anon',a.attrelid,a.attname,'REFERENCES')
        
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'REFERENCES')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'REFERENCES')
        
        OR has_column_privilege('service_role',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'REFERENCES')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'REFERENCES')
        
      )
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: API-role column ACL remains on legacy member-private table';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c,
         LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
    WHERE c.oid='public.sports_member_private'::regclass
      AND x.grantee=0
      AND x.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: PUBLIC retains a legacy member-private table grant';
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
    RAISE EXCEPTION 'post-cutover failure: PUBLIC retains a legacy member-private column grant';
  END IF;

  -- Encrypted sidecar remains inaccessible directly, even to service_role.
  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force_rls
  FROM pg_class c
  WHERE c.oid='private.sports_member_private'::regclass;
  IF NOT v_rls OR NOT v_force_rls THEN
    RAISE EXCEPTION 'encrypted sidecar must retain ENABLE and FORCE RLS';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c,
         LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
    WHERE c.oid='private.sports_member_private'::regclass
      AND x.grantee=0
      AND x.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: PUBLIC retains an encrypted-sidecar table grant';
  END IF;

  IF has_table_privilege('anon','private.sports_member_private','SELECT')
     OR has_table_privilege('anon','private.sports_member_private','INSERT')
     OR has_table_privilege('anon','private.sports_member_private','UPDATE')
     OR has_table_privilege('anon','private.sports_member_private','DELETE')
     OR has_table_privilege('anon','private.sports_member_private','TRUNCATE')
     OR has_table_privilege('anon','private.sports_member_private','REFERENCES')
     OR has_table_privilege('anon','private.sports_member_private','TRIGGER')
     OR has_table_privilege('authenticated','private.sports_member_private','SELECT')
     OR has_table_privilege('authenticated','private.sports_member_private','INSERT')
     OR has_table_privilege('authenticated','private.sports_member_private','UPDATE')
     OR has_table_privilege('authenticated','private.sports_member_private','DELETE')
     OR has_table_privilege('authenticated','private.sports_member_private','TRUNCATE')
     OR has_table_privilege('authenticated','private.sports_member_private','REFERENCES')
     OR has_table_privilege('authenticated','private.sports_member_private','TRIGGER')
     OR has_table_privilege('service_role','private.sports_member_private','SELECT')
     OR has_table_privilege('service_role','private.sports_member_private','INSERT')
     OR has_table_privilege('service_role','private.sports_member_private','UPDATE')
     OR has_table_privilege('service_role','private.sports_member_private','DELETE')
     OR has_table_privilege('service_role','private.sports_member_private','TRUNCATE')
     OR has_table_privilege('service_role','private.sports_member_private','REFERENCES')
     OR has_table_privilege('service_role','private.sports_member_private','TRIGGER') THEN
    RAISE EXCEPTION 'post-cutover failure: an API role has direct encrypted-sidecar table access';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid='private.sports_member_private'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('anon',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'UPDATE')
      )
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: direct encrypted-sidecar column ACL remains';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a,
         LATERAL aclexplode(coalesce(a.attacl, '{}'::aclitem[])) x
    WHERE a.attrelid='private.sports_member_private'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND x.grantee=0
      AND x.privilege_type IN ('SELECT','INSERT','UPDATE','REFERENCES')
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: PUBLIC retains an encrypted-sidecar column grant';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid IN (
      'public.sports_member_private'::regclass,
      'private.sports_member_private'::regclass
    )
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('anon',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('anon',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('anon',a.attrelid,a.attname,'REFERENCES')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('authenticated',a.attrelid,a.attname,'REFERENCES')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'SELECT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'INSERT')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'UPDATE')
        OR has_column_privilege('service_role',a.attrelid,a.attname,'REFERENCES')
      )
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: direct column privileges remain for an API role on a private member table';
  END IF;

  -- PostgREST-facing RPCs are the only client access path: authenticated only.
  IF NOT has_function_privilege(
       'authenticated',
       'public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     )
     OR has_function_privilege(
       'service_role',
       'public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)','EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)','EXECUTE'
     )
     OR has_function_privilege(
       'service_role',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)','EXECUTE'
     ) THEN
    RAISE EXCEPTION 'post-cutover failure: encrypted envelope RPC execute ACL is not authenticated-only';
  END IF;

  -- Check the RLS policy catalog for the tenant-admin legacy policy being
  -- removed/disabled as part of cutover. A retained policy is not itself access
  -- if all grants are revoked, but its presence is a migration-completeness flag.
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_member_private'
      AND policyname IN (
        'sports_member_private_select_admin',
        'sports_member_private_insert_admin',
        'sports_member_private_update_admin',
        'sports_member_private_delete_owner'
      )
  ) THEN
    RAISE EXCEPTION 'post-cutover failure: legacy compatibility RLS policies remain; remove them in the cutover migration';
  END IF;
END;
$$;

\echo 'Post-cutover legacy/private ACL acceptance assertions passed. This is catalog verification only; role-behavior RPC integration tests must also pass.'
