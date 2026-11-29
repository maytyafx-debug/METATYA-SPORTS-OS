
begin;

-- Member history: tenant-admin read only from the client API.
-- No direct client INSERT/UPDATE/DELETE/TRUNCATE; server-side audit writers
-- continue to use the service_role / SECURITY DEFINER path.
revoke all privileges on table public.sports_member_history
  from public, anon, authenticated;
grant select on table public.sports_member_history to authenticated;

drop policy if exists sports_member_history_insert_admin
  on public.sports_member_history;

alter table public.sports_member_history enable row level security;
alter table public.sports_member_history force row level security;

-- Keep the existing tenant-scoped SELECT policy. Fail closed if it is absent.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='sports_member_history'
      and policyname='sports_member_history_select_admin'
      and cmd='SELECT'
  ) then
    raise exception 'Expected tenant-scoped sports_member_history SELECT policy is missing';
  end if;
end;
$$;

-- Private member attributes. phone/national_id values must be encrypted by
-- the application before storage; encryption keys must never be stored here.
create table if not exists public.sports_member_private (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  member_id uuid not null,
  birth_date date,
  phone_encrypted bytea,
  national_id_encrypted bytea,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sports_member_private_member_tenant_unique
    unique (tenant_id, member_id),
  constraint sports_member_private_member_tenant_fk
    foreign key (member_id, tenant_id)
    references public.sports_members (id, tenant_id)
    on delete cascade
);

alter table public.sports_member_private enable row level security;
alter table public.sports_member_private force row level security;

revoke all privileges on table public.sports_member_private
  from public, anon, authenticated;
grant select on table public.sports_member_private to authenticated;
grant select, insert, update, delete
  on table public.sports_member_private to service_role;

drop policy if exists "Admins can view private info"
  on public.sports_member_private;
drop policy if exists sports_member_private_select_admin
  on public.sports_member_private;

create policy sports_member_private_select_admin
  on public.sports_member_private
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sports_tenant_memberships m
      where m.tenant_id = sports_member_private.tenant_id
        and m.user_id = (select auth.uid())
        and m.role in ('owner', 'admin')
        and m.status = 'active'
    )
  );

comment on table public.sports_member_private is
  'Tenant-scoped private member attributes. phone_encrypted and national_id_encrypted must contain application-encrypted ciphertext; keys are held outside PostgreSQL. birth_date is plaintext and must only be selected through the tenant-admin RLS policy.';

commit;
