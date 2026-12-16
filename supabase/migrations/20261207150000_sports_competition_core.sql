-- Additive competition and schedule foundation for the shared officials engine.
-- Apply only through reviewed migration workflow; never run directly against live production.
begin;

create table if not exists public.sports_competitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.sports_tenants(id) on delete restrict,
  event_id uuid not null,
  sport_catalogue_id uuid not null references public.sports_catalogue(id) on delete restrict,
  competition_code varchar(50) not null,
  format_code varchar(40) not null,
  ruleset_code varchar(80) not null,
  ruleset_version integer not null default 1 check (ruleset_version > 0),
  status text not null default 'draft'
    check (status in ('draft','open','closed','in_progress','completed','cancelled')),
  configuration jsonb not null default '{}'::jsonb
    check (jsonb_typeof(configuration) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id),
  unique (tenant_id, competition_code),
  foreign key (event_id, tenant_id)
    references public.sports_events(id, tenant_id) on delete restrict,
  check (char_length(trim(competition_code)) between 2 and 50),
  check (competition_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]*$'),
  check (char_length(trim(format_code)) between 2 and 40),
  check (char_length(trim(ruleset_code)) between 2 and 80)
);

create index if not exists sports_competitions_tenant_status_idx
  on public.sports_competitions(tenant_id, status, created_at desc);
create index if not exists sports_competitions_event_idx
  on public.sports_competitions(tenant_id, event_id);

create or replace function public.enforce_sports_competition_event_sport()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  event_sport_id uuid;
begin
  select e.sport_catalogue_id into event_sport_id
  from public.sports_events e
  where e.id = new.event_id and e.tenant_id = new.tenant_id;

  if not found then
    raise exception 'competition event does not belong to tenant';
  end if;
  if event_sport_id is null or event_sport_id <> new.sport_catalogue_id then
    raise exception 'competition sport must match the event canonical sport';
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_event_sport_guard on public.sports_competitions;
create trigger sports_competition_event_sport_guard
before insert or update of tenant_id, event_id, sport_catalogue_id
on public.sports_competitions
for each row execute function public.enforce_sports_competition_event_sport();

create table if not exists public.sports_competition_schedule (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  competition_id uuid not null,
  schedule_code varchar(50) not null,
  unit_kind text not null
    check (unit_kind in ('event','match','heat','session','round','station')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone_name varchar(64) not null,
  status text not null default 'draft'
    check (status in ('draft','published','in_progress','completed','cancelled')),
  location text,
  notes varchar(1000),
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  unique (competition_id, schedule_code),
  foreign key (competition_id, tenant_id)
    references public.sports_competitions(id, tenant_id) on delete restrict,
  check (char_length(trim(schedule_code)) between 2 and 50),
  check (ends_at > starts_at),
  check (char_length(trim(timezone_name)) between 1 and 64),
  check (location is null or char_length(location) <= 180),
  check (notes is null or char_length(notes) <= 1000)
);

create index if not exists sports_competition_schedule_tenant_time_idx
  on public.sports_competition_schedule(tenant_id, starts_at, ends_at);
create index if not exists sports_competition_schedule_competition_time_idx
  on public.sports_competition_schedule(competition_id, starts_at);

create or replace function public.enforce_sports_competition_schedule_timezone()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from pg_catalog.pg_timezone_names z
    where z.name = new.timezone_name
  ) then
    raise exception 'timezone_name must be a valid IANA timezone';
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_schedule_timezone_guard on public.sports_competition_schedule;
create trigger sports_competition_schedule_timezone_guard
before insert or update of timezone_name
on public.sports_competition_schedule
for each row execute function public.enforce_sports_competition_schedule_timezone();

alter table public.sports_competitions enable row level security;
alter table public.sports_competitions force row level security;
alter table public.sports_competition_schedule enable row level security;
alter table public.sports_competition_schedule force row level security;

drop policy if exists sports_competitions_select_member on public.sports_competitions;
create policy sports_competitions_select_member
on public.sports_competitions for select to authenticated
using (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competitions.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active'
));

drop policy if exists sports_competitions_write_admin on public.sports_competitions;
create policy sports_competitions_write_admin
on public.sports_competitions for all to authenticated
using (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competitions.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active' and tm.role in ('owner','admin')
))
with check (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competitions.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active' and tm.role in ('owner','admin')
));

drop policy if exists sports_competition_schedule_select_member on public.sports_competition_schedule;
create policy sports_competition_schedule_select_member
on public.sports_competition_schedule for select to authenticated
using (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competition_schedule.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active'
));

drop policy if exists sports_competition_schedule_write_admin on public.sports_competition_schedule;
create policy sports_competition_schedule_write_admin
on public.sports_competition_schedule for all to authenticated
using (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competition_schedule.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active' and tm.role in ('owner','admin')
))
with check (exists (
  select 1 from public.sports_tenant_memberships tm
  where tm.tenant_id = sports_competition_schedule.tenant_id
    and tm.user_id = (select auth.uid())
    and tm.status = 'active' and tm.role in ('owner','admin')
));

revoke all on public.sports_competitions, public.sports_competition_schedule from public, anon;
grant select, insert, update on public.sports_competitions, public.sports_competition_schedule to authenticated;

commit;
