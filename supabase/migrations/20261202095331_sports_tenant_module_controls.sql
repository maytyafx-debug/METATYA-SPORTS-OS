-- Organization-scoped module availability controls.
-- Defaults are fail-closed: absent rows mean disabled.
create table if not exists public.sports_tenant_modules (
  tenant_id uuid not null references public.sports_tenants(id) on delete cascade,
  module_key text not null check (module_key ~ '^[a-z][a-z0-9-]{0,79}$'),
  enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, module_key)
);

create index if not exists sports_tenant_modules_tenant_enabled_idx
  on public.sports_tenant_modules (tenant_id, enabled);

alter table public.sports_tenant_modules enable row level security;

drop policy if exists sports_tenant_modules_select_member
  on public.sports_tenant_modules;
create policy sports_tenant_modules_select_member
  on public.sports_tenant_modules
  for select to authenticated
  using (
    exists (
      select 1
      from public.sports_tenant_memberships membership
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
    )
  );

drop policy if exists sports_tenant_modules_insert_admin
  on public.sports_tenant_modules;
create policy sports_tenant_modules_insert_admin
  on public.sports_tenant_modules
  for insert to authenticated
  with check (
    updated_by = (select auth.uid())
    and exists (
      select 1
      from public.sports_tenant_memberships membership
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
    )
  );

drop policy if exists sports_tenant_modules_update_admin
  on public.sports_tenant_modules;
create policy sports_tenant_modules_update_admin
  on public.sports_tenant_modules
  for update to authenticated
  using (
    exists (
      select 1
      from public.sports_tenant_memberships membership
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
    )
  )
  with check (
    updated_by = (select auth.uid())
    and exists (
      select 1
      from public.sports_tenant_memberships membership
      where membership.tenant_id = sports_tenant_modules.tenant_id
        and membership.user_id = (select auth.uid())
        and membership.status = 'active'
        and membership.role in ('owner', 'admin')
    )
  );

revoke all on public.sports_tenant_modules from public, anon, authenticated;
grant select, insert, update on public.sports_tenant_modules to authenticated;
