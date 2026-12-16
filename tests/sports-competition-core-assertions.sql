-- Assertions for the additive competition and schedule foundation.
do $$
declare
  table_count integer;
  forced_count integer;
  policy_count integer;
begin
  select count(*) into table_count
  from information_schema.tables
  where table_schema='public'
    and table_name in ('sports_competitions','sports_competition_schedule');
  if table_count <> 2 then
    raise exception 'expected both competition foundation tables';
  end if;

  select count(*) into forced_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public'
    and c.relname in ('sports_competitions','sports_competition_schedule')
    and c.relrowsecurity and c.relforcerowsecurity;
  if forced_count <> 2 then
    raise exception 'both competition tables must ENABLE and FORCE RLS';
  end if;

  select count(*) into policy_count
  from pg_policies
  where schemaname='public'
    and tablename in ('sports_competitions','sports_competition_schedule')
    and policyname in (
      'sports_competitions_select_member','sports_competitions_write_admin',
      'sports_competition_schedule_select_member','sports_competition_schedule_write_admin'
    );
  if policy_count <> 4 then
    raise exception 'expected four tenant-scoped read/write policies';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname='sports_competitions_event_id_tenant_id_fkey'
      and conrelid='public.sports_competitions'::regclass
  ) then
    raise exception 'competition must reference event within same tenant';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname='sports_competition_schedule_competition_id_tenant_id_fkey'
      and conrelid='public.sports_competition_schedule'::regclass
  ) then
    raise exception 'schedule must reference competition within same tenant';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.sports_competition_schedule'::regclass
      and contype='c'
      and pg_get_constraintdef(oid) like '%ends_at > starts_at%'
  ) then
    raise exception 'schedule interval must be positive';
  end if;
end;
$$;
