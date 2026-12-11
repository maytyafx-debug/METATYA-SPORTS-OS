-- Catalog assertions for the tenant-module RLS reconciliation.
-- Run only against a disposable/test database after applying the companion migration.
-- This file is read-only and creates no fixtures.

do $$
declare
  v_pk text[];
  v_select_qual text;
  v_insert_check text;
  v_update_using text;
  v_update_check text;
  v_rls boolean;
  v_force_rls boolean;
begin
  select c.relrowsecurity, c.relforcerowsecurity
    into v_rls, v_force_rls
  from pg_class c
  where c.oid = 'public.sports_tenant_modules'::regclass;

  if v_rls is distinct from true then
    raise exception 'RLS must remain enabled';
  end if;
  if v_force_rls is distinct from false then
    raise exception 'FORCE RLS must remain disabled';
  end if;

  select array_agg(a.attname order by k.ord)
    into v_pk
  from pg_index i
  cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
  join pg_attribute a
    on a.attrelid = i.indrelid and a.attnum = k.attnum
  where i.indrelid = 'public.sports_tenant_modules'::regclass
    and i.indisprimary;

  if v_pk is distinct from array['tenant_id', 'module_key']::text[] then
    raise exception 'Unexpected primary key: %', v_pk;
  end if;

  select qual into v_select_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'sports_tenant_modules'
    and policyname = 'sports_tenant_modules_select_member'
    and cmd = 'SELECT';

  select with_check into v_insert_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'sports_tenant_modules'
    and policyname = 'sports_tenant_modules_insert_admin'
    and cmd = 'INSERT';

  select qual, with_check into v_update_using, v_update_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'sports_tenant_modules'
    and policyname = 'sports_tenant_modules_update_admin'
    and cmd = 'UPDATE';

  if v_select_qual is null
     or position('membership.status' in lower(v_select_qual)) = 0
     or position('tenant.status' in lower(v_select_qual)) = 0
     or position('active' in lower(v_select_qual)) = 0 then
    raise exception 'SELECT policy must enforce active membership and active tenant status';
  end if;

  if v_insert_check is null
     or position('enabled = false' in lower(v_insert_check)) = 0
     or position('updated_by' in lower(v_insert_check)) = 0
     or position('membership.status' in lower(v_insert_check)) = 0
     or position('membership.role' in lower(v_insert_check)) = 0
     or position('tenant.status' in lower(v_insert_check)) = 0
     or position('owner' in lower(v_insert_check)) = 0
     or position('admin' in lower(v_insert_check)) = 0 then
    raise exception 'INSERT policy is missing disabled-seed, actor, active tenant/membership, or owner/admin checks';
  end if;

  if v_update_using is null
     or position('membership.status' in lower(v_update_using)) = 0
     or position('membership.role' in lower(v_update_using)) = 0
     or position('tenant.status' in lower(v_update_using)) = 0
     or position('active' in lower(v_update_using)) = 0
     or v_update_check is null
     or position('updated_by' in lower(v_update_check)) = 0
     or position('membership.status' in lower(v_update_check)) = 0
     or position('membership.role' in lower(v_update_check)) = 0
     or position('tenant.status' in lower(v_update_check)) = 0
     or position('active' in lower(v_update_check)) = 0 then
    raise exception 'UPDATE policy is missing actor, active tenant/membership, or owner/admin checks';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'sports_tenant_modules'
      and cmd = 'DELETE'
  ) then
    raise exception 'DELETE policy must not exist';
  end if;

  if has_table_privilege('authenticated', 'public.sports_tenant_modules', 'DELETE') then
    raise exception 'authenticated must not have DELETE privilege';
  end if;

  if not has_table_privilege('authenticated', 'public.sports_tenant_modules', 'SELECT')
     or not has_table_privilege('authenticated', 'public.sports_tenant_modules', 'INSERT')
     or not has_table_privilege('authenticated', 'public.sports_tenant_modules', 'UPDATE') then
    raise exception 'Expected authenticated SELECT/INSERT/UPDATE grants are missing';
  end if;
end
$$;
