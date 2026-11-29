\set ON_ERROR_STOP on

DO $$
DECLARE
  v_rls boolean;
  v_force_rls boolean;
  v_data_columns integer;
BEGIN
  IF to_regclass('public.sports_member_history') IS NULL THEN
    RAISE EXCEPTION 'sports_member_history is missing';
  END IF;
  IF to_regclass('private.sports_member_private') IS NULL THEN
    RAISE EXCEPTION 'encrypted private.sports_member_private is missing';
  END IF;
  IF to_regclass('public.sports_members_id_tenant_id_uidx') IS NULL THEN
    RAISE EXCEPTION 'tenant-composite member key required by encrypted sidecar FK is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='private.sports_member_private'::regclass
      AND confrelid='public.sports_members'::regclass
      AND contype='f'
  ) THEN
    RAISE EXCEPTION 'encrypted sidecar tenant-scoped member foreign key is missing';
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force_rls
  FROM pg_class c
  WHERE c.oid = 'public.sports_member_history'::regclass;
  IF NOT v_rls OR NOT v_force_rls THEN
    RAISE EXCEPTION 'member history must have RLS and FORCE RLS enabled';
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force_rls
  FROM pg_class c
  WHERE c.oid = 'private.sports_member_private'::regclass;
  IF NOT v_rls OR NOT v_force_rls THEN
    RAISE EXCEPTION 'encrypted private sidecar must have RLS and FORCE RLS enabled';
  END IF;

  IF has_table_privilege('anon','public.sports_member_history','SELECT')
     OR has_table_privilege('anon','public.sports_member_history','INSERT')
     OR has_table_privilege('anon','public.sports_member_history','UPDATE')
     OR has_table_privilege('anon','public.sports_member_history','DELETE')
     OR has_table_privilege('anon','public.sports_member_history','TRUNCATE') THEN
    RAISE EXCEPTION 'anon retains a member-history table privilege';
  END IF;

  IF NOT has_table_privilege('authenticated','public.sports_member_history','SELECT')
     OR has_table_privilege('authenticated','public.sports_member_history','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_history','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_history','DELETE')
     OR has_table_privilege('authenticated','public.sports_member_history','TRUNCATE') THEN
    RAISE EXCEPTION 'authenticated member-history privileges are not SELECT-only';
  END IF;

  IF has_table_privilege('service_role','public.sports_member_history','SELECT')
      OR has_table_privilege('service_role','public.sports_member_history','INSERT')
      OR has_table_privilege('service_role','public.sports_member_history','UPDATE')
      OR has_table_privilege('service_role','public.sports_member_history','DELETE')
      OR has_table_privilege('service_role','public.sports_member_history','TRUNCATE') THEN
    RAISE EXCEPTION 'service_role must not have direct member-history table privileges';
  END IF;

  -- Table-level REVOKE does not clear independent column ACLs.
  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid='public.sports_member_history'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('anon', a.attrelid, a.attname, 'INSERT') OR
        has_column_privilege('anon', a.attrelid, a.attname, 'UPDATE') OR
        has_column_privilege('anon', a.attrelid, a.attname, 'REFERENCES') OR
        has_column_privilege('authenticated', a.attrelid, a.attname, 'INSERT') OR
        has_column_privilege('authenticated', a.attrelid, a.attname, 'UPDATE') OR
        has_column_privilege('authenticated', a.attrelid, a.attname, 'REFERENCES') OR
        has_column_privilege('service_role', a.attrelid, a.attname, 'SELECT') OR
        has_column_privilege('service_role', a.attrelid, a.attname, 'INSERT') OR
        has_column_privilege('service_role', a.attrelid, a.attname, 'UPDATE') OR
        has_column_privilege('service_role', a.attrelid, a.attname, 'REFERENCES')
      )
  ) THEN
    RAISE EXCEPTION 'member-history column-level mutation privileges remain';
  END IF;

  IF has_table_privilege('anon','private.sports_member_private','SELECT')
     OR has_table_privilege('anon','private.sports_member_private','INSERT')
     OR has_table_privilege('anon','private.sports_member_private','UPDATE')
     OR has_table_privilege('anon','private.sports_member_private','DELETE')
     OR has_table_privilege('authenticated','private.sports_member_private','SELECT')
     OR has_table_privilege('authenticated','private.sports_member_private','INSERT')
     OR has_table_privilege('authenticated','private.sports_member_private','UPDATE')
     OR has_table_privilege('authenticated','private.sports_member_private','DELETE') THEN
    RAISE EXCEPTION 'client roles have direct access to encrypted private sidecar';
  END IF;

  IF has_table_privilege('service_role','private.sports_member_private','SELECT')
     OR has_table_privilege('service_role','private.sports_member_private','INSERT')
     OR has_table_privilege('service_role','private.sports_member_private','UPDATE')
     OR has_table_privilege('service_role','private.sports_member_private','DELETE')
     OR has_table_privilege('service_role','public.sports_member_private','SELECT')
     OR has_table_privilege('service_role','public.sports_member_private','INSERT')
     OR has_table_privilege('service_role','public.sports_member_private','UPDATE')
     OR has_table_privilege('service_role','public.sports_member_private','DELETE') THEN
    RAISE EXCEPTION 'service_role retains direct access to a member-private sidecar';
  END IF;

  IF NOT has_column_privilege('service_role','public.sports_members','id','SELECT')
     OR NOT has_column_privilege('service_role','public.sports_members','tenant_id','SELECT')
     OR NOT has_column_privilege('service_role','public.sports_members','full_name','SELECT')
     OR has_column_privilege('service_role','public.sports_members','phone','SELECT')
     OR has_column_privilege('service_role','public.sports_members','birth_date','SELECT') THEN
    RAISE EXCEPTION 'service_role member-directory SELECT ACL is not least-privilege';
  END IF;

  -- Catch inherited/legacy column grants on any other member field too.
  -- The service role may read only the three directory columns above and may
  -- not mutate or reference any member column directly.
  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid='public.sports_members'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        (a.attname NOT IN ('id', 'tenant_id', 'full_name')
          AND has_column_privilege('service_role', a.attrelid, a.attname, 'SELECT'))
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'INSERT')
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'UPDATE')
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'REFERENCES')
      )
  ) THEN
    RAISE EXCEPTION 'service_role has member-column privileges outside the read-only directory contract';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    WHERE a.attrelid IN (
      'private.sports_member_private'::regclass,
      'public.sports_member_private'::regclass
    )
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        has_column_privilege('service_role', a.attrelid, a.attname, 'SELECT')
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'INSERT')
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'UPDATE')
        OR has_column_privilege('service_role', a.attrelid, a.attname, 'REFERENCES')
      )
  ) THEN
    RAISE EXCEPTION 'service_role retains column-level access to a member-private sidecar';
  END IF;

  SELECT count(*) INTO v_data_columns
  FROM information_schema.columns
  WHERE table_schema='private'
    AND table_name='sports_member_private'
    AND column_name IN ('phone','birth_date');
  IF v_data_columns <> 0 THEN
    RAISE EXCEPTION 'encrypted private sidecar must not contain plaintext phone/birth_date columns';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='sports_member_history'
      AND policyname='sports_member_history_select_admin'
      AND cmd='SELECT'
  ) THEN
    RAISE EXCEPTION 'tenant-admin SELECT policy is missing on member history';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='sports_member_history'
      AND policyname='sports_member_history_insert_admin'
  ) THEN
    RAISE EXCEPTION 'obsolete direct INSERT policy remains on member history';
  END IF;

  -- The encrypted write RPC must derive actor identity from auth.uid(),
  -- enforce tenant owner/admin membership, and remain unavailable to anon/service_role.
  IF to_regprocedure('public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)') IS NULL THEN
    RAISE EXCEPTION 'authenticated encrypted member-private write RPC is missing';
  END IF;

  IF NOT has_function_privilege(
       'authenticated',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'service_role',
       'public.upsert_sports_member_private_envelope(uuid,uuid,bytea,bytea,bytea,smallint,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'encrypted member-private RPC execute ACL is not least-privilege';
  END IF;

 
  IF NOT has_function_privilege(
       'authenticated',
       'public.get_sports_member_private_envelope(uuid,uuid)',
       'EXECUTE'
     )
     OR has_function_privilege('anon','public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE')
     OR has_function_privilege('service_role','public.get_sports_member_private_envelope(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'encrypted member-private read RPC execute ACL is not least-privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname='public'
      AND p.proname='upsert_sports_member_private_envelope'
      AND r.rolname='postgres'
      AND p.prosecdef
      AND 'search_path=pg_catalog' = ANY (p.proconfig)
  ) THEN
    RAISE EXCEPTION 'encrypted member-private RPC must be postgres-owned SECURITY DEFINER with fixed search_path';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_member_history'::regclass
      AND tgname='sports_member_history_immutable'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_member_history'::regclass
      AND tgname='sports_member_history_no_truncate'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'member history append-only guards are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_members'::regclass
      AND tgname='sports_members_audit_history'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='private.sports_member_private'::regclass
      AND tgname='sports_member_private_encrypted_audit_history'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'member or encrypted-sidecar audit trigger is missing';
  END IF;
END;
$$;

-- Exercise the audit path with synthetic values and prove that neither plaintext
-- private fields nor encrypted envelope bytes are copied into history JSON.
BEGIN;
DO $$
DECLARE
  v_tenant_id uuid := '10000000-0000-4000-8000-000000000001';
  v_member_id uuid := gen_random_uuid();
  v_data jsonb;
BEGIN
  INSERT INTO public.sports_members
    (id, tenant_id, full_name, sport_type, phone, birth_date, status)
  VALUES
    (v_member_id, v_tenant_id, 'Synthetic Privacy Audit Member',
     'volleyball', '+10000000991', DATE '2000-01-01', 'active');

  SELECT new_data INTO v_data
  FROM public.sports_member_history
  WHERE member_id=v_member_id AND change_type='create'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_data IS NULL OR v_data ? 'phone' OR v_data ? 'birth_date' THEN
    RAISE EXCEPTION 'member-create audit contains plaintext private fields or is missing';
  END IF;

  UPDATE public.sports_members
  SET phone='+10000000992'
  WHERE id=v_member_id AND tenant_id=v_tenant_id;

  SELECT new_data INTO v_data
  FROM public.sports_member_history
  WHERE member_id=v_member_id
    AND new_data->>'private_fields_changed'='true'
  LIMIT 1;

  IF v_data IS NULL OR v_data ? 'phone' OR v_data ? 'birth_date'
     OR v_data->>'private_fields_changed' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'member private-field update audit is not safely redacted';
  END IF;

  INSERT INTO private.sports_member_private
    (member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version)
  VALUES
    (v_member_id, v_tenant_id, decode('aabbccdd','hex'),
     decode(repeat('00',12),'hex'), decode(repeat('00',16),'hex'), 1);

  SELECT new_data INTO v_data
  FROM public.sports_member_history
  WHERE member_id=v_member_id
    AND new_data->>'encrypted_private_record_present'='true'
  LIMIT 1;

  IF v_data IS NULL
     OR v_data ? 'encrypted_payload'
     OR v_data ? 'nonce'
     OR v_data ? 'auth_tag' THEN
    RAISE EXCEPTION 'encrypted sidecar audit leaked envelope bytes';
  END IF;
END;
$$;
ROLLBACK;

\echo 'Member history ACL, append-only, encrypted sidecar and redacted audit assertions passed.'
