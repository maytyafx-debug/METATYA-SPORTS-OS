-- Add an explicit organizational tree without changing tenant identity or membership scope.
-- Membership is NOT inherited from parent to child: every tenant remains an independent
-- authorization boundary and resolveTenant continues to require direct active membership.

begin;

-- Keep trigger implementation outside the exposed Data API schemas.
create schema if not exists private authorization postgres;
revoke all on schema private from public, anon, authenticated;

alter table public.sports_tenants
  add column if not exists parent_tenant_id uuid,
  add column if not exists organization_type text not null default 'organization';

alter table public.sports_tenants
  drop constraint if exists sports_tenants_organization_type_check;
alter table public.sports_tenants
  add constraint sports_tenants_organization_type_check
  check (organization_type in ('province', 'discipline_federation', 'county', 'club', 'organization'))
  not valid;
alter table public.sports_tenants
  validate constraint sports_tenants_organization_type_check;

alter table public.sports_tenants
  drop constraint if exists sports_tenants_not_own_parent_check;
alter table public.sports_tenants
  add constraint sports_tenants_not_own_parent_check
  check (parent_tenant_id is null or parent_tenant_id <> id)
  not valid;
alter table public.sports_tenants
  validate constraint sports_tenants_not_own_parent_check;

alter table public.sports_tenants
  drop constraint if exists sports_tenants_parent_tenant_fk;
alter table public.sports_tenants
  add constraint sports_tenants_parent_tenant_fk
  foreign key (parent_tenant_id)
  references public.sports_tenants(id)
  on delete restrict
  not valid;
alter table public.sports_tenants
  validate constraint sports_tenants_parent_tenant_fk;

create index if not exists sports_tenants_parent_type_idx
  on public.sports_tenants(parent_tenant_id, organization_type)
  where parent_tenant_id is not null;

create or replace function private.prevent_tenant_hierarchy_cycle()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  would_cycle boolean;
begin
  -- Serialize hierarchy edits so concurrent transactions cannot introduce a cycle.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('sports_tenant_hierarchy'));

  if new.parent_tenant_id is null then
    return new;
  end if;

  if new.parent_tenant_id = new.id then
    raise exception 'a tenant cannot be its own parent'
      using errcode = '23514';
  end if;

  with recursive ancestors(id, parent_tenant_id) as (
    select t.id, t.parent_tenant_id
      from public.sports_tenants as t
     where t.id = new.parent_tenant_id
    union
    select p.id, p.parent_tenant_id
      from public.sports_tenants as p
      join ancestors as a on p.id = a.parent_tenant_id
  )
  select exists(select 1 from ancestors where id = new.id)
    into would_cycle;

  if would_cycle then
    raise exception 'tenant hierarchy cycle is not allowed'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_tenant_hierarchy_cycle() from public, anon, authenticated;

drop trigger if exists sports_tenants_prevent_hierarchy_cycle on public.sports_tenants;
create trigger sports_tenants_prevent_hierarchy_cycle
before insert or update of parent_tenant_id on public.sports_tenants
for each row execute function private.prevent_tenant_hierarchy_cycle();

-- Classify the already-established provincial root; do not create duplicate tenants.
update public.sports_tenants
   set organization_type = 'province',
       updated_at = now()
 where slug = 'ilam-sports-board'
   and parent_tenant_id is null
   and organization_type = 'organization';

comment on column public.sports_tenants.parent_tenant_id is
  'Optional parent organization. Parent-child structure is organizational only; membership is never inherited.';
comment on column public.sports_tenants.organization_type is
  'Organization node type: province, discipline_federation, county, club, or generic organization.';

commit;
