\set ON_ERROR_STOP on
do $$
declare
  required_indexes text[] := array[
    'sports_member_accounts_linked_by_idx',
    'sports_member_accounts_member_tenant_idx',
    'sports_member_history_changed_by_idx',
    'sports_member_history_member_tenant_idx',
    'sports_membership_renewal_requested_by_idx',
    'sports_membership_renewal_reviewed_by_idx',
    'sports_membership_renewal_member_tenant_idx',
    'sports_specialist_profile_history_changed_by_idx'
  ];
  missing text[];
begin
  select array_agg(required_name) into missing
  from unnest(required_indexes) as required_name
  where not exists (select 1 from pg_indexes where schemaname='public' and indexname=required_name);
  if missing is not null then
    raise exception 'Missing foreign-key covering indexes: %', array_to_string(missing, ', ');
  end if;
end;
$$;
