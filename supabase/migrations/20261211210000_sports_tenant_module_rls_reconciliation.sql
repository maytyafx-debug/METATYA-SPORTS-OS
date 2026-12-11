-- Reconcile tenant-module RLS against the already-applied production schema.
-- Forward-only policy change: preserve table shape, rows, grants, and module flags.
-- DO NOT apply to production until disposable-project behavioral tests pass and approval is given.

drop policy if exists sports_tenant_modules_select_member on public.sports_tenant_modules;
create policy sports_tenant_modules_select_member
  on public.sports_tenant_modules
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sports_tenant_memberships membership
      join public.sports_tenants tenant
        on tenant.id = membership.tenant_id
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and tenant.status = 'active'
    )
  );

drop policy if exists sports_tenant_modules_insert_admin on public.sports_tenant_modules;
create policy sports_tenant_modules_insert_admin
  on public.sports_tenant_modules
  for insert
  to authenticated
  with check (
    enabled = false
    and updated_by = (select auth.uid())
    and exists (
      select 1
      from public.sports_tenant_memberships membership
      join public.sports_tenants tenant
        on tenant.id = membership.tenant_id
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
        and tenant.status = 'active'
    )
  );

drop policy if exists sports_tenant_modules_update_admin on public.sports_tenant_modules;
create policy sports_tenant_modules_update_admin
  on public.sports_tenant_modules
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.sports_tenant_memberships membership
      join public.sports_tenants tenant
        on tenant.id = membership.tenant_id
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
        and tenant.status = 'active'
    )
  )
  with check (
    updated_by = (select auth.uid())
    and exists (
      select 1
      from public.sports_tenant_memberships membership
      join public.sports_tenants tenant
        on tenant.id = membership.tenant_id
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
        and tenant.status = 'active'
    )
  );

-- Intentionally unchanged:
-- * composite primary key (tenant_id, module_key)
-- * generic module_key check constraint
-- * RLS enabled, but not FORCE RLS
-- * authenticated SELECT/INSERT/UPDATE grants; no DELETE grant or policy
-- * all existing rows and enabled flags
