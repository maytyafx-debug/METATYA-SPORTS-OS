-- TEST-ONLY synthetic fixture.
-- The isolated migration chain does not reconstruct the live specialist-profile
-- tables because their exact historical source migrations are among the recovery gaps.
-- This fixture models only the audited table names, RLS-enabled state, policy shape,
-- and grants needed to test the narrow privilege-revocation proposal.
-- It is never applied to the connected Supabase project.

\set ON_ERROR_STOP on
begin;

do $$
begin
  if to_regclass('public.sports_tenants') is null
     or to_regclass('public.sports_tenant_memberships') is null then
    raise exception 'Shared tenant prerequisites are missing for specialist ACL fixture';
  end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then
    raise exception 'Supabase-compatible authenticated role is missing';
  end if;
end
$$;

create table if not exists public.sports_coach_profiles (
  id uuid primary key,
  tenant_id uuid not null,
  profile_data jsonb not null default '{}'::jsonb
);

create table if not exists public.sports_referee_profiles (
  id uuid primary key,
  tenant_id uuid not null,
  profile_data jsonb not null default '{}'::jsonb
);

create table if not exists public.sports_specialist_profile_history (
  id uuid primary key,
  tenant_id uuid not null,
  specialist_type text not null,
  specialist_profile_id uuid not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.sports_coach_profiles enable row level security;
alter table public.sports_referee_profiles enable row level security;
alter table public.sports_specialist_profile_history enable row level security;

-- The shared CI bootstrap grants broad default privileges to PUBLIC/anon/authenticated.
-- Clear those test-only defaults so the fixture matches the audited live ACL shape.
revoke all privileges on table
  public.sports_coach_profiles,
  public.sports_referee_profiles,
  public.sports_specialist_profile_history
from public, anon, authenticated;

grant select, insert, update, truncate, references, trigger, maintain
  on table public.sports_coach_profiles to authenticated;
grant select, insert, update, truncate, references, trigger, maintain
  on table public.sports_referee_profiles to authenticated;
-- Match the live ACL: specialist history has no authenticated DELETE grant.
grant select, insert, truncate, references, trigger, maintain
  on table public.sports_specialist_profile_history to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policy
    where polrelid='public.sports_coach_profiles'::regclass
      and polname='sports_coach_profiles_admin_manage'
  ) then
    create policy sports_coach_profiles_admin_manage
    on public.sports_coach_profiles for all to authenticated
    using (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_coach_profiles.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ))
    with check (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_coach_profiles.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ));
  end if;

  if not exists (
    select 1 from pg_policy
    where polrelid='public.sports_referee_profiles'::regclass
      and polname='sports_referee_profiles_admin_manage'
  ) then
    create policy sports_referee_profiles_admin_manage
    on public.sports_referee_profiles for all to authenticated
    using (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_referee_profiles.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ))
    with check (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_referee_profiles.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ));
  end if;

  if not exists (
    select 1 from pg_policy
    where polrelid='public.sports_specialist_profile_history'::regclass
      and polname='sports_specialist_history_admin_read'
  ) then
    create policy sports_specialist_history_admin_read
    on public.sports_specialist_profile_history for select to authenticated
    using (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_specialist_profile_history.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ));
  end if;

  if not exists (
    select 1 from pg_policy
    where polrelid='public.sports_specialist_profile_history'::regclass
      and polname='sports_specialist_history_admin_insert'
  ) then
    create policy sports_specialist_history_admin_insert
    on public.sports_specialist_profile_history for insert to authenticated
    with check (exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=sports_specialist_profile_history.tenant_id
        and tm.user_id=(select auth.uid())
        and tm.status='active'
        and tm.role in ('owner','admin')
    ));
  end if;
end
$$;

commit;
