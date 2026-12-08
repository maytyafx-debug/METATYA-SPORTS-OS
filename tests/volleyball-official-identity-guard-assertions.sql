-- Assertions for the member-first guard on the legacy volleyball adapter.
do $$
declare
  v_function boolean;
  v_insert_policy text;
  v_update_policy text;
begin
  select exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'sports_volleyball_validate_official'
      and pg_get_functiondef(p.oid) like '%sports_member_accounts%'
      and pg_get_functiondef(p.oid) like '%sports_referee_profiles%'
      and pg_get_functiondef(p.oid) like '%sports_members%'
  ) into v_function;

  if not v_function then
    raise exception 'volleyball official trigger must resolve member, account and referee profile';
  end if;

  select with_check into v_insert_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'sports_volleyball_match_officials'
    and policyname = 'volleyball_officials_insert';

  if v_insert_policy is null
     or v_insert_policy not like '%owner%'
     or v_insert_policy not like '%admin%'
     or v_insert_policy like '%staff%' then
    raise exception 'direct official inserts must be restricted to owner/admin';
  end if;

  select qual into v_update_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'sports_volleyball_match_officials'
    and policyname = 'volleyball_officials_update';

  if v_update_policy is null
     or v_update_policy not like '%owner%'
     or v_update_policy not like '%admin%'
     or v_update_policy like '%staff%' then
    raise exception 'direct official updates must be restricted to owner/admin';
  end if;
end;
$$;
