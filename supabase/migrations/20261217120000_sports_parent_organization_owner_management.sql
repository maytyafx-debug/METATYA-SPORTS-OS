-- Owner-only, reversible management for root organizations.
-- No tenant identifiers, memberships, child links, or historical rows are deleted.
begin;

create or replace function public.sports_update_parent_organization(
  p_tenant_id uuid,
  p_name text,
  p_status text
)
returns table(id uuid, name text, slug text, status text, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_tenant_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_name is null or length(trim(p_name)) not between 2 and 160 then
    raise exception 'organization name must contain 2 to 160 characters' using errcode = '22023';
  end if;

  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'organization status must be active or suspended' using errcode = '22023';
  end if;

  select t.id into v_tenant_id
  from public.sports_tenants t
  join public.sports_tenant_memberships m on m.tenant_id = t.id
  where t.id = p_tenant_id
    and t.parent_tenant_id is null
    and m.user_id = auth.uid()
    and m.status = 'active'
    and m.role = 'owner'
  for update of t;

  if v_tenant_id is null then
    raise exception 'active owner membership in a root organization is required' using errcode = '42501';
  end if;

  if p_status = 'suspended' and exists (
    select 1 from public.sports_tenants c
    where c.parent_tenant_id = v_tenant_id and c.status = 'active'
  ) then
    raise exception 'active child organizations must be suspended before the parent organization' using errcode = '23514';
  end if;

  update public.sports_tenants t
  set name = trim(p_name),
      status = p_status,
      updated_at = now()
  where t.id = v_tenant_id;

  return query
    select t.id, t.name, t.slug, t.status, t.updated_at
    from public.sports_tenants t
    where t.id = v_tenant_id;
end;
$$;

revoke all on function public.sports_update_parent_organization(uuid,text,text) from public, anon;
grant execute on function public.sports_update_parent_organization(uuid,text,text) to authenticated;

commit;
