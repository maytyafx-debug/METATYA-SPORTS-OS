\set ON_ERROR_STOP on

DO $$
DECLARE
  v_force boolean;
  v_policy_count integer;
  v_actor_column boolean;
  v_legacy_actor_column boolean;
BEGIN
  SELECT relforcerowsecurity INTO v_force
  FROM pg_class WHERE oid = 'public.sports_tenant_modules'::regclass;
  IF NOT coalesce(v_force, false) THEN
    RAISE EXCEPTION 'tenant module registry must enforce RLS';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'sports_tenant_modules'
    AND policyname IN (
      'sports_tenant_modules_select_member',
      'sports_tenant_modules_insert_admin',
      'sports_tenant_modules_update_admin',
      'sports_tenant_modules_delete_admin'
    );
  IF v_policy_count <> 4 THEN
    RAISE EXCEPTION 'tenant module registry policies are incomplete';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sports_tenant_modules'
      AND column_name = 'updated_by'
  ) INTO v_actor_column;
  IF NOT v_actor_column THEN
    RAISE EXCEPTION 'tenant module registry must expose updated_by';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sports_tenant_modules'
      AND column_name = 'enabled_by'
  ) INTO v_legacy_actor_column;
  IF NOT v_legacy_actor_column THEN
    RAISE EXCEPTION 'tenant module registry must preserve the legacy enabled_by column';
  END IF;

  IF has_table_privilege('anon', 'public.sports_tenant_modules', 'SELECT')
     OR has_table_privilege('anon', 'public.sports_tenant_modules', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.sports_tenant_modules', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.sports_tenant_modules', 'UPDATE') THEN
    RAISE EXCEPTION 'tenant module registry grants are not least privilege';
  END IF;
END $$;

-- The owner can configure only their own tenant. No production rows are used;
-- the migration replay database is isolated and populated with synthetic fixtures.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000010', false);

INSERT INTO public.sports_tenant_modules (tenant_id, module_key, enabled, updated_by)
VALUES ('10000000-0000-4000-8000-000000000001', 'public-portal', false, auth.uid());

UPDATE public.sports_tenant_modules
SET enabled = true, updated_by = auth.uid()
WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
  AND module_key = 'public-portal';

DO $$
DECLARE
  v_own_count integer;
  v_cross_count integer;
BEGIN
  SELECT count(*) INTO v_own_count
  FROM public.sports_tenant_modules
  WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
    AND module_key = 'public-portal'
    AND enabled = true;

  SELECT count(*) INTO v_cross_count
  FROM public.sports_tenant_modules
  WHERE tenant_id = '10000000-0000-4000-8000-000000000002';

  IF v_own_count <> 1 OR v_cross_count <> 0 THEN
    RAISE EXCEPTION 'tenant module registry leaked or failed to persist owner configuration';
  END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000011', false);
DO $$
DECLARE
  v_enabled boolean;
BEGIN
  UPDATE public.sports_tenant_modules
  SET enabled = false
  WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
    AND module_key = 'public-portal';

  SELECT enabled INTO v_enabled
  FROM public.sports_tenant_modules
  WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
    AND module_key = 'public-portal';

  IF v_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'non-admin tenant member changed a module setting';
  END IF;
END $$;
RESET ROLE;

\echo 'Tenant-scoped central module registry assertions passed.'
