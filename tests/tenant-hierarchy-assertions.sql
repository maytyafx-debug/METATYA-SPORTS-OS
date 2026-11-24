\set ON_ERROR_STOP on

begin;

do $$
declare
  province_id uuid;
  county_id uuid;
  club_id uuid;
  cycle_rejected boolean := false;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema='public' and table_name='sports_tenants' and column_name='parent_tenant_id'
  ) or not exists (
    select 1 from information_schema.columns
     where table_schema='public' and table_name='sports_tenants' and column_name='organization_type'
  ) then
    raise exception 'sports_tenants hierarchy columns are missing';
  end if;

  insert into public.sports_tenants(name, slug, organization_type)
  values ('Replay province', 'replay-province-' || gen_random_uuid()::text, 'province')
  returning id into province_id;

  insert into public.sports_tenants(name, slug, organization_type, parent_tenant_id)
  values ('Replay county', 'replay-county-' || gen_random_uuid()::text, 'county', province_id)
  returning id into county_id;

  insert into public.sports_tenants(name, slug, organization_type, parent_tenant_id)
  values ('Replay club', 'replay-club-' || gen_random_uuid()::text, 'club', county_id)
  returning id into club_id;

  if not exists (
    select 1 from public.sports_tenants
     where id=club_id and parent_tenant_id=county_id and organization_type='club'
  ) then
    raise exception 'tenant parent-child chain was not persisted';
  end if;

  begin
    update public.sports_tenants set parent_tenant_id=club_id where id=province_id;
  exception when check_violation then
    cycle_rejected := true;
  end;

  if not cycle_rejected then
    raise exception 'tenant hierarchy cycle was not rejected';
  end if;

  if exists (
    select 1 from pg_trigger
     where tgname='sports_tenants_prevent_hierarchy_cycle' and not tgisinternal
  ) is false then
    raise exception 'tenant hierarchy cycle trigger is missing';
  end if;
end;
$$;

rollback;
