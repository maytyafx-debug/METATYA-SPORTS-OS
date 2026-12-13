-- PROPOSAL ONLY — NOT A Supabase migration.
-- METATYA Talent Marketplace foundation.
-- This file is intentionally outside supabase/migrations because the repository's
-- historical migration chain is not reconciled. Do not execute against any database.
begin;

create table if not exists public.sports_market_athletes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name varchar(150) not null check (char_length(trim(full_name)) between 2 and 150),
  sport_name varchar(100) not null check (char_length(trim(sport_name)) between 2 and 100),
  sport_slug varchar(100),
  discipline varchar(120),
  city varchar(120),
  country_code char(2) not null default 'IR',
  bio varchar(2000),
  career_started_year smallint check (career_started_year between 1900 and 2100),
  achievements text[] not null default '{}',
  records jsonb not null default '[]'::jsonb check (jsonb_typeof(records) = 'array'),
  sponsorship_pitch varchar(2000),
  age_band varchar(20) not null default 'undisclosed'
    check (age_band in ('under_18','18_plus','undisclosed')),
  guardian_consent_status varchar(20) not null default 'not_required'
    check (guardian_consent_status in ('not_required','pending','approved','rejected')),
  profile_visibility varchar(20) not null default 'private'
    check (profile_visibility in ('public','private')),
  profile_status varchar(20) not null default 'draft'
    check (profile_status in ('draft','published','paused')),
  verification_status varchar(20) not null default 'unverified'
    check (verification_status in ('unverified','pending','verified','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    age_band <> 'under_18'
    or (profile_status <> 'published' and profile_visibility <> 'public')
    or guardian_consent_status = 'approved'
  )
);

create table if not exists public.sports_market_sponsors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  organization_name varchar(180) not null check (char_length(trim(organization_name)) between 2 and 180),
  contact_name varchar(150),
  industry varchar(120),
  city varchar(120),
  country_code char(2) not null default 'IR',
  website_url text,
  description varchar(2000),
  verification_status varchar(20) not null default 'pending'
    check (verification_status in ('pending','verified','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sports_market_contracts (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete restrict,
  athlete_user_id uuid not null references auth.users(id) on delete restrict,
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete restrict,
  sponsor_user_id uuid not null references auth.users(id) on delete restrict,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  status varchar(24) not null default 'requested'
    check (status in ('requested','negotiating','accepted','declined','signed','completed','cancelled')),
  proposal_title varchar(180) not null check (char_length(trim(proposal_title)) between 2 and 180),
  proposal_details varchar(3000),
  proposed_amount numeric(14,2) check (proposed_amount is null or proposed_amount >= 0),
  currency char(3) not null default 'IRR',
  commission_rate numeric(5,2) check (commission_rate is null or commission_rate between 0 and 100),
  commission_amount numeric(14,2) check (commission_amount is null or commission_amount >= 0),
  commission_status varchar(20) not null default 'not_calculated'
    check (commission_status in ('not_calculated','pending','payable','paid','waived')),
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create index if not exists sports_market_athletes_public_search_idx
  on public.sports_market_athletes (sport_name, city)
  where profile_status = 'published' and profile_visibility = 'public';
create index if not exists sports_market_athletes_user_idx
  on public.sports_market_athletes (user_id);
create index if not exists sports_market_sponsors_user_idx
  on public.sports_market_sponsors (user_id);
create index if not exists sports_market_contracts_athlete_idx
  on public.sports_market_contracts (athlete_id, created_at desc);
create index if not exists sports_market_contracts_sponsor_idx
  on public.sports_market_contracts (sponsor_id, created_at desc);

alter table public.sports_market_athletes enable row level security;
alter table public.sports_market_athletes force row level security;
alter table public.sports_market_sponsors enable row level security;
alter table public.sports_market_sponsors force row level security;
alter table public.sports_market_contracts enable row level security;
alter table public.sports_market_contracts force row level security;

revoke all on public.sports_market_athletes from anon, authenticated;
revoke all on public.sports_market_sponsors from anon, authenticated;
revoke all on public.sports_market_contracts from anon, authenticated;

grant select on public.sports_market_athletes to anon, authenticated;
grant insert, update, select on public.sports_market_athletes to authenticated;
grant select, insert, update on public.sports_market_sponsors to authenticated;
grant select, insert on public.sports_market_contracts to authenticated;

drop policy if exists sports_market_athletes_public_read on public.sports_market_athletes;
create policy sports_market_athletes_public_read
on public.sports_market_athletes for select to anon, authenticated
using (
  profile_status = 'published'
  and profile_visibility = 'public'
  and verification_status = 'verified'
  and age_band <> 'under_18'
);

drop policy if exists sports_market_athletes_owner_read on public.sports_market_athletes;
create policy sports_market_athletes_owner_read
on public.sports_market_athletes for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists sports_market_athletes_owner_insert on public.sports_market_athletes;
create policy sports_market_athletes_owner_insert
on public.sports_market_athletes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and verification_status in ('unverified','pending')
  and (age_band <> 'under_18' or
       (profile_status = 'draft' and profile_visibility = 'private' and guardian_consent_status = 'pending'))
);

drop policy if exists sports_market_athletes_owner_update on public.sports_market_athletes;
create policy sports_market_athletes_owner_update
on public.sports_market_athletes for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and verification_status in ('unverified','pending')
  and (age_band <> 'under_18' or
       (profile_status = 'draft' and profile_visibility = 'private' and guardian_consent_status = 'pending'))
);

drop policy if exists sports_market_sponsors_owner_read on public.sports_market_sponsors;
create policy sports_market_sponsors_owner_read
on public.sports_market_sponsors for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists sports_market_sponsors_owner_insert on public.sports_market_sponsors;
create policy sports_market_sponsors_owner_insert
on public.sports_market_sponsors for insert to authenticated
with check (user_id = (select auth.uid()) and verification_status = 'pending');

drop policy if exists sports_market_sponsors_owner_update on public.sports_market_sponsors;
create policy sports_market_sponsors_owner_update
on public.sports_market_sponsors for update to authenticated
using (user_id = (select auth.uid()) and verification_status = 'pending')
with check (user_id = (select auth.uid()) and verification_status = 'pending');

drop policy if exists sports_market_contracts_participant_read on public.sports_market_contracts;
create policy sports_market_contracts_participant_read
on public.sports_market_contracts for select to authenticated
using (
  athlete_user_id = (select auth.uid())
  or sponsor_user_id = (select auth.uid())
);

drop policy if exists sports_market_contracts_verified_sponsor_insert on public.sports_market_contracts;
create policy sports_market_contracts_verified_sponsor_insert
on public.sports_market_contracts for insert to authenticated
with check (
  created_by = (select auth.uid())
  and sponsor_user_id = (select auth.uid())
  and athlete_user_id = (select a.user_id from public.sports_market_athletes a where a.id = athlete_id)
  and status = 'requested'
  and commission_rate is null
  and commission_amount is null
  and commission_status = 'not_calculated'
  and exists (
    select 1 from public.sports_market_sponsors s
    where s.id = sponsor_id
      and s.user_id = (select auth.uid())
      and s.verification_status = 'verified'
  )
  and exists (
    select 1 from public.sports_market_athletes a
    where a.id = athlete_id
      and a.profile_status = 'published'
      and a.profile_visibility = 'public'
      and a.age_band <> 'under_18'
  )
);

comment on table public.sports_market_athletes is
  'Cross-sport public athlete marketplace profiles; no direct contact or sensitive identity fields.';
comment on table public.sports_market_sponsors is
  'Private sponsor organization profiles; verification is operator-controlled.';
comment on table public.sports_market_contracts is
  'Sponsorship request/contract lifecycle. Commission fields are server/operator controlled and must not be client supplied.';

commit;
