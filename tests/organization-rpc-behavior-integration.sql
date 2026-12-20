\set ON_ERROR_STOP on

-- Behavioral authorization test against the isolated CI database only.
begin;

insert into auth.users(id) values
 ('20000000-0000-4000-8000-000000000010'),
 ('20000000-0000-4000-8000-000000000011'),
 ('20000000-0000-4000-8000-000000000012'),
 ('20000000-0000-4000-8000-000000000013');

insert into public.sports_tenants(id,name,slug,status,organization_type)
values ('20000000-0000-4000-8000-000000000001',
        'RPC Authorization Fixture','rpc-authorization-parent','active','province');

insert into public.sports_tenant_memberships(tenant_id,user_id,role,status) values
 ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000010','owner','active'),
 ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000011','admin','active'),
 ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000012','coach','active');

set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000010',true);

do $$
declare v_child uuid; v_count integer;
begin
  select id into v_child
    from public.sports_create_child_organization(
      '20000000-0000-4000-8000-000000000001',
      'Owner-created club','rpc-owner-child','club');
  if v_child is null then raise exception 'owner could not create a child organization'; end if;
  select count(*) into v_count
    from public.sports_list_child_organizations('20000000-0000-4000-8000-000000000001');
  if v_count <> 1 then raise exception 'owner could not list child organizations'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000011',true);

do $$
declare v_child uuid; v_count integer;
begin
  select id into v_child
    from public.sports_create_child_organization(
      '20000000-0000-4000-8000-000000000001',
      'Admin-created club','rpc-admin-child','club');
  if v_child is null then raise exception 'admin could not create a child organization'; end if;
  select count(*) into v_count
    from public.sports_list_child_organizations('20000000-0000-4000-8000-000000000001');
  if v_count <> 2 then raise exception 'admin could not list child organizations'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000012',true);

do $$
begin
  begin
    perform 1 from public.sports_list_child_organizations('20000000-0000-4000-8000-000000000001');
    raise exception 'ordinary member unexpectedly listed child organizations';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.sports_create_child_organization(
      '20000000-0000-4000-8000-000000000001',
      'Forbidden club','rpc-member-forbidden','club');
    raise exception 'ordinary member unexpectedly created a child organization';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000013',true);

do $$
begin
  begin
    perform 1 from public.sports_list_child_organizations('20000000-0000-4000-8000-000000000001');
    raise exception 'non-member unexpectedly listed child organizations';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.sports_create_child_organization(
      '20000000-0000-4000-8000-000000000001',
      'Forbidden outsider club','rpc-outsider-forbidden','club');
    raise exception 'non-member unexpectedly created a child organization';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

do $$
declare
  owner_id uuid := '20000000-0000-4000-8000-000000000010';
  admin_id uuid := '20000000-0000-4000-8000-000000000011';
  member_id uuid := '20000000-0000-4000-8000-000000000012';
  owner_child uuid;
  admin_child uuid;
begin
  select id into owner_child from public.sports_tenants where slug='rpc-owner-child';
  select id into admin_child from public.sports_tenants where slug='rpc-admin-child';
  if owner_child is null or admin_child is null then
    raise exception 'expected child organizations were not persisted';
  end if;
  if not exists(select 1 from public.sports_tenant_memberships
      where tenant_id=owner_child and user_id=owner_id and role='owner' and status='active')
     or not exists(select 1 from public.sports_tenant_memberships
      where tenant_id=admin_child and user_id=admin_id and role='owner' and status='active') then
    raise exception 'creator did not receive an independent owner membership';
  end if;
  if exists(select 1 from public.sports_tenant_memberships
      where tenant_id=owner_child and user_id in (admin_id,member_id))
     or exists(select 1 from public.sports_tenant_memberships
      where tenant_id=admin_child and user_id in (owner_id,member_id)) then
    raise exception 'parent memberships were incorrectly inherited by a child';
  end if;
end;
$$;

rollback;
