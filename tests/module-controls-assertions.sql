do $$
declare
  v_rls boolean;
  v_policy_count integer;
begin
  select relrowsecurity into v_rls
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='sports_tenant_modules';

  if v_rls is distinct from true then
    raise exception 'sports_tenant_modules must have RLS enabled';
  end if;

  select count(*) into v_policy_count
  from pg_policies
  where schemaname='public'
    and tablename='sports_tenant_modules'
    and policyname in (
      'sports_tenant_modules_select_member',
      'sports_tenant_modules_insert_admin',
      'sports_tenant_modules_update_admin'
    );

  if v_policy_count <> 3 then
    raise exception 'expected exactly three module-control RLS policies, found %', v_policy_count;
  end if;

  if not has_table_privilege('authenticated','public.sports_tenant_modules','SELECT')
     or not has_table_privilege('authenticated','public.sports_tenant_modules','INSERT')
     or not has_table_privilege('authenticated','public.sports_tenant_modules','UPDATE') then
    raise exception 'authenticated role is missing required module-control privileges';
  end if;

  if has_table_privilege('authenticated','public.sports_tenant_modules','DELETE') then
    raise exception 'authenticated role must not have DELETE privilege on module controls';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_insert_admin'
      and with_check ilike '%owner%' and with_check ilike '%admin%'
      and with_check ilike '%auth.uid%'
  ) then
    raise exception 'module insert policy must enforce owner/admin and actor identity';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_update_admin'
      and qual ilike '%owner%' and qual ilike '%admin%'
      and with_check ilike '%auth.uid%'
  ) then
    raise exception 'module update policy must enforce owner/admin and actor identity';
  end if;
end $$;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sports_tenant_modules'
      and column_name='updated_by'
  ) then
    raise exception 'module controls must expose updated_by actor column';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_insert_admin'
      and with_check ilike '%enabled = false%'
      and with_check ilike '%tenant.status%'
      and with_check ilike '%auth.uid%'
  ) then
    raise exception 'module insert policy must require disabled initial state, active tenant and actor identity';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_update_admin'
      and qual ilike '%tenant.status%'
      and with_check ilike '%tenant.status%'
  ) then
    raise exception 'module update policy must require an active tenant in both USING and WITH CHECK';
  end if;

select 'module controls RLS assertions passed' as result;
