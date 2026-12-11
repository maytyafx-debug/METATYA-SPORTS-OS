-- Behavioral RLS checks against the production-shape table in disposable PostgreSQL only.
-- Uses synthetic tenant/user fixtures from migration-replay-pre-security-seed.sql.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id)
VALUES ('10000000-0000-4000-8000-000000000013')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
VALUES ('10000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000013','member','inactive')
ON CONFLICT DO NOTHING;

-- Owner can seed only disabled modules and can later activate through UPDATE.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);

INSERT INTO public.sports_tenant_modules(tenant_id,module_key,enabled,updated_by)
VALUES ('10000000-0000-4000-8000-000000000001','rls-behavior-seed',false,auth.uid());

DO $$
BEGIN
  BEGIN
    INSERT INTO public.sports_tenant_modules(tenant_id,module_key,enabled,updated_by)
    VALUES ('10000000-0000-4000-8000-000000000001','rls-behavior-active-insert',true,auth.uid());
    RAISE EXCEPTION 'owner must not INSERT an enabled module';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

UPDATE public.sports_tenant_modules
SET enabled=true, updated_by=auth.uid()
WHERE tenant_id='10000000-0000-4000-8000-000000000001'
  AND module_key='rls-behavior-seed';

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_tenant_modules
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND module_key='rls-behavior-seed' AND enabled=true;
  IF n<>1 THEN RAISE EXCEPTION 'owner UPDATE activation did not persist'; END IF;
  SELECT count(*) INTO n FROM public.sports_tenant_modules
  WHERE tenant_id='10000000-0000-4000-8000-000000000002';
  IF n<>0 THEN RAISE EXCEPTION 'cross-tenant registry rows leaked'; END IF;
END $$;

RESET ROLE;

-- An ordinary coach can read its tenant's registry but cannot change it.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',true);
DO $$
DECLARE n integer; affected integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_tenant_modules
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND module_key='rls-behavior-seed';
  IF n<>1 THEN RAISE EXCEPTION 'active ordinary member cannot read own tenant registry'; END IF;

  UPDATE public.sports_tenant_modules
  SET enabled=false, updated_by=auth.uid()
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND module_key='rls-behavior-seed';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected<>0 THEN RAISE EXCEPTION 'ordinary member changed registry row'; END IF;
END $$;
RESET ROLE;

-- An inactive membership sees no tenant registry rows.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',true);
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_tenant_modules
  WHERE tenant_id='10000000-0000-4000-8000-000000000001';
  IF n<>0 THEN RAISE EXCEPTION 'inactive member can read tenant registry'; END IF;
END $$;
RESET ROLE;

-- An otherwise active owner cannot read rows while the tenant is suspended.
UPDATE public.sports_tenants SET status='suspended'
WHERE id='10000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',true);
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_tenant_modules
  WHERE tenant_id='10000000-0000-4000-8000-000000000002';
  IF n<>0 THEN RAISE EXCEPTION 'suspended tenant registry is visible'; END IF;
END $$;
RESET ROLE;

ROLLBACK;
\echo 'Tenant-module RLS behavioral assertions passed.';
