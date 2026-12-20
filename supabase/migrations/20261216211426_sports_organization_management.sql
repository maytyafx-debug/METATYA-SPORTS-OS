-- Organization management RPCs and guarded Ilam hierarchy backfill.
begin;

create or replace function public.sports_list_child_organizations(p_parent_tenant_id uuid)
returns table(id uuid, name text, slug text, status text, organization_type text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.sports_tenant_memberships m
    join public.sports_tenants p on p.id = m.tenant_id
    where m.tenant_id = p_parent_tenant_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner','admin') and p.status = 'active'
  ) then
    raise exception 'organization administrator access required' using errcode = '42501';
  end if;
  return query select c.id, c.name, c.slug, c.status, c.organization_type, c.created_at
    from public.sports_tenants c where c.parent_tenant_id = p_parent_tenant_id
    order by c.created_at desc;
end;
$$;

create or replace function public.sports_create_child_organization(
  p_parent_tenant_id uuid, p_name text, p_slug text, p_organization_type text
)
returns table(id uuid, name text, slug text, status text, organization_type text, created_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_parent_id uuid; v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode = '42501'; end if;
  select p.id into v_parent_id
    from public.sports_tenants p join public.sports_tenant_memberships m on m.tenant_id = p.id
    where p.id = p_parent_tenant_id and p.status = 'active' and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner','admin')
    for update of p;
  if v_parent_id is null then raise exception 'organization administrator access required' using errcode = '42501'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 160 then
    raise exception 'organization name must contain 2 to 160 characters' using errcode = '22023';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'organization slug is invalid' using errcode = '22023';
  end if;
  if p_organization_type is null or p_organization_type not in ('discipline_federation','county','club','organization') then
    raise exception 'organization type is invalid' using errcode = '22023';
  end if;
  insert into public.sports_tenants(name, slug, status, created_by, parent_tenant_id, organization_type)
    values(trim(p_name), p_slug, 'active', auth.uid(), v_parent_id, p_organization_type)
    returning sports_tenants.id into v_id;
  insert into public.sports_tenant_memberships(tenant_id, user_id, role, status)
    values(v_id, auth.uid(), 'owner', 'active');
  return query select t.id, t.name, t.slug, t.status, t.organization_type, t.created_at
    from public.sports_tenants t where t.id = v_id;
end;
$$;

revoke all on function public.sports_list_child_organizations(uuid) from public, anon;
revoke all on function public.sports_create_child_organization(uuid,text,text,text) from public, anon;
grant execute on function public.sports_list_child_organizations(uuid) to authenticated;
grant execute on function public.sports_create_child_organization(uuid,text,text,text) to authenticated;

-- Only link the three known tenants; abort on missing or conflicting records.
do $$
declare v_parent uuid; v_shooting uuid; v_football uuid;
begin
  select id into v_parent from public.sports_tenants where slug='ilam-sports-board';
  select id into v_shooting from public.sports_tenants where slug='ilam-shooting';
  select id into v_football from public.sports_tenants where slug='ilam-football';
  if v_parent is null or v_shooting is null or v_football is null then
    raise exception 'required Ilam tenant is missing; hierarchy backfill aborted';
  end if;
  if exists(select 1 from public.sports_tenants where id in (v_shooting,v_football)
    and parent_tenant_id is not null and parent_tenant_id <> v_parent) then
    raise exception 'an Ilam child tenant already has a different parent; hierarchy backfill aborted';
  end if;
  update public.sports_tenants set parent_tenant_id=v_parent,
    organization_type='discipline_federation', updated_at=now()
    where id in (v_shooting,v_football)
      and (parent_tenant_id is distinct from v_parent or organization_type is distinct from 'discipline_federation');
end;
$$;
commit;
