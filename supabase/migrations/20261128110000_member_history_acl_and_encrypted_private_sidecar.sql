-- METATYA Sports OS: forward-only member history ACL hardening and encrypted private sidecar.
-- This migration is safe for isolated replay only until separately reviewed and approved.
-- It does not backfill or copy plaintext private fields; application-layer AEAD is required.
begin;

do $$
begin
  if to_regclass('public.sports_members') is null then
    raise exception 'Required relation public.sports_members is missing';
  end if;
  if to_regclass('public.sports_member_history') is null then
    raise exception 'Required relation public.sports_member_history is missing';
  end if;
  if to_regclass('public.sports_tenant_memberships') is null
     or to_regclass('public.sports_tenants') is null then
    raise exception 'Required tenant authorization relations are missing';
  end if;
end;
$$;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Keep the canonical tenant-role helper available for RLS policies even when
-- the historical source migration that originally introduced it is absent.
create or replace function private.has_active_tenant_role(
  p_tenant_id uuid,
  p_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.sports_tenant_memberships as m
    join public.sports_tenants as t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and t.status = 'active'
      and (p_roles is null or m.role = any (p_roles))
  );
$$;
alter function private.has_active_tenant_role(uuid, text[]) owner to postgres;
revoke all on function private.has_active_tenant_role(uuid, text[]) from public, anon;
grant execute on function private.has_active_tenant_role(uuid, text[]) to authenticated;

-- Member history is readable only through the tenant-admin RLS policy.
-- Client roles cannot append, mutate, delete, truncate, or maintain this table.
alter table public.sports_member_history enable row level security;
alter table public.sports_member_history force row level security;

drop policy if exists sports_member_history_select_admin on public.sports_member_history;
create policy sports_member_history_select_admin
on public.sports_member_history
for select to authenticated
using (
  (select private.has_active_tenant_role(
    tenant_id, array['owner', 'admin']::text[]
  ))
);

drop policy if exists sports_member_history_insert_admin on public.sports_member_history;

revoke all privileges on table public.sports_member_history
from public, anon, authenticated, service_role;
grant select on table public.sports_member_history to authenticated, service_role;

create or replace function private.reject_sports_member_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'sports member history is append-only'
    using errcode = '55000';
end;
$$;
alter function private.reject_sports_member_history_mutation() owner to postgres;
revoke all on function private.reject_sports_member_history_mutation()
from public, anon, authenticated, service_role;

drop trigger if exists sports_member_history_immutable on public.sports_member_history;
drop trigger if exists sports_member_history_no_truncate on public.sports_member_history;
create trigger sports_member_history_immutable
before update or delete on public.sports_member_history
for each row execute function private.reject_sports_member_history_mutation();
create trigger sports_member_history_no_truncate
before truncate on public.sports_member_history
for each statement execute function private.reject_sports_member_history_mutation();

-- The historical public.sports_member_private relation remains a compatibility
-- surface for the current application and its existing RLS contract. Do not
-- move, revoke, or drop it in this migration. Its plaintext-to-AEAD backfill
-- and client-path cutover require a separate reviewed application change.

-- Remove direct API-role access to legacy plaintext columns. The encrypted
-- sidecar below is the only approved future storage contract for private data.
-- METATYA Sports OS: forward-only member history ACL hardening and encrypted private sidecar.
-- This migration is safe for isolated replay only until separately reviewed and approved.
-- It does not backfill or copy plaintext private fields; application-layer AEAD is required.
begin;

do $$
begin
  if to_regclass('public.sports_members') is null then
    raise exception 'Required relation public.sports_members is missing';
  end if;
  if to_regclass('public.sports_member_history') is null then
    raise exception 'Required relation public.sports_member_history is missing';
  end if;
  if to_regclass('public.sports_tenant_memberships') is null
     or to_regclass('public.sports_tenants') is null then
    raise exception 'Required tenant authorization relations are missing';
  end if;
end;
$$;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Keep the canonical tenant-role helper available for RLS policies even when
-- the historical source migration that originally introduced it is absent.
create or replace function private.has_active_tenant_role(
  p_tenant_id uuid,
  p_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.sports_tenant_memberships as m
    join public.sports_tenants as t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and t.status = 'active'
      and (p_roles is null or m.role = any (p_roles))
  );
$$;
alter function private.has_active_tenant_role(uuid, text[]) owner to postgres;
revoke all on function private.has_active_tenant_role(uuid, text[]) from public, anon;
grant execute on function private.has_active_tenant_role(uuid, text[]) to authenticated;

-- Member history is readable only through the tenant-admin RLS policy.
-- Client roles cannot append, mutate, delete, truncate, or maintain this table.
alter table public.sports_member_history enable row level security;
alter table public.sports_member_history force row level security;

drop policy if exists sports_member_history_select_admin on public.sports_member_history;
create policy sports_member_history_select_admin
on public.sports_member_history
for select to authenticated
using (
  (select private.has_active_tenant_role(
    tenant_id, array['owner', 'admin']::text[]
  ))
);

drop policy if exists sports_member_history_insert_admin on public.sports_member_history;

revoke all privileges on table public.sports_member_history
from public, anon, authenticated;
grant select on table public.sports_member_history to authenticated, service_role;

create or replace function private.reject_sports_member_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'sports member history is append-only'
    using errcode = '55000';
end;
$$;
alter function private.reject_sports_member_history_mutation() owner to postgres;
revoke all on function private.reject_sports_member_history_mutation()
from public, anon, authenticated, service_role;

drop trigger if exists sports_member_history_immutable on public.sports_member_history;
drop trigger if exists sports_member_history_no_truncate on public.sports_member_history;
create trigger sports_member_history_immutable
before update or delete on public.sports_member_history
for each row execute function private.reject_sports_member_history_mutation();
create trigger sports_member_history_no_truncate
before truncate on public.sports_member_history
for each statement execute function private.reject_sports_member_history_mutation();

-- The historical public.sports_member_private relation remains a compatibility
-- surface for the current application and its existing RLS contract. Do not
-- move, revoke, or drop it in this migration. Its plaintext-to-AEAD backfill
-- and client-path cutover require a separate reviewed application change.

-- Remove direct API-role access to legacy plaintext columns. The encrypted
-- sidecar below is the only approved future storage contract for private data.
revoke all privileges (phone, birth_date)
on table public.sports_members
from public, anon, authenticated, service_role;

-- Application-layer AEAD envelope. Keys never live in PostgreSQL or migrations.
-- No plaintext backfill is attempted here.
create table if not exists private.sports_member_private (
  member_id uuid not null,
  tenant_id uuid not null,
  encrypted_payload bytea not null check (octet_length(encrypted_payload) > 0),
  nonce bytea not null check (octet_length(nonce) = 12),
  auth_tag bytea not null check (octet_length(auth_tag) = 16),
  key_version smallint not null check (key_version > 0),
  encryption_algorithm text not null default 'AES-256-GCM'
    check (encryption_algorithm = 'AES-256-GCM'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (member_id, tenant_id),
  foreign key (member_id, tenant_id)
    references public.sports_members(id, tenant_id) on delete cascade
);

alter table private.sports_member_private enable row level security;
alter table private.sports_member_private force row level security;
revoke all privileges on table private.sports_member_private
from public, anon, authenticated, service_role;
grant select, insert, update, delete
on table private.sports_member_private to service_role;

-- Audit public member changes without placing phone, birth_date, ciphertext,
-- nonce, or authentication tags in history JSON.
create or replace function private.capture_sports_member_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_old_data jsonb;
  v_new_data jsonb;
  v_private_changed boolean := false;
  v_change_type varchar(50);
begin
  if tg_op = 'INSERT' then
    v_new_data := to_jsonb(new) - 'phone' - 'birth_date';
    v_private_changed := new.phone is not null or new.birth_date is not null;
    if v_private_changed then
      v_new_data := v_new_data || jsonb_build_object('private_fields_present', true);
    end if;

    insert into public.sports_member_history
      (tenant_id, member_id, changed_by, change_type, old_data, new_data)
    values
      (new.tenant_id, new.id, (select auth.uid()), 'create', null, v_new_data);
    return new;
  end if;

  v_old_data := to_jsonb(old) - 'phone' - 'birth_date';
  v_new_data := to_jsonb(new) - 'phone' - 'birth_date';
  v_private_changed :=
    (to_jsonb(old) -> 'phone') is distinct from (to_jsonb(new) -> 'phone')
    or (to_jsonb(old) -> 'birth_date') is distinct from (to_jsonb(new) -> 'birth_date');

  if v_old_data is not distinct from v_new_data and not v_private_changed then
    return new;
  end if;

  if v_private_changed then
    v_old_data := v_old_data || jsonb_build_object('private_fields_changed', true);
    v_new_data := v_new_data || jsonb_build_object('private_fields_changed', true);
  end if;

  v_change_type := case
    when old.status = 'active' and new.status in ('inactive', 'suspended')
      then 'deactivate'
    else 'update'
  end;

  insert into public.sports_member_history
    (tenant_id, member_id, changed_by, change_type, old_data, new_data)
  values
    (new.tenant_id, new.id, (select auth.uid()), v_change_type, v_old_data, v_new_data);
  return new;
end;
$$;
alter function private.capture_sports_member_history() owner to postgres;
revoke all on function private.capture_sports_member_history()
from public, anon, authenticated, service_role;

drop trigger if exists sports_members_audit_history on public.sports_members;
create trigger sports_members_audit_history
after insert or update on public.sports_members
for each row execute function private.capture_sports_member_history();

-- Encrypted-sidecar audit stores metadata only, never the encrypted bytes.
create or replace function private.capture_encrypted_sports_member_private_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_member_id uuid;
  v_tenant_id uuid;
  v_change_type varchar(50);
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if tg_op = 'DELETE' then
    v_member_id := old.member_id;
    v_tenant_id := old.tenant_id;
    v_change_type := 'update';
    v_old_data := jsonb_build_object('encrypted_private_record_present', true);
    v_new_data := jsonb_build_object('encrypted_private_record_present', false);
  elsif tg_op = 'INSERT' then
    v_member_id := new.member_id;
    v_tenant_id := new.tenant_id;
    v_change_type := 'create';
    v_old_data := null;
    v_new_data := jsonb_build_object('encrypted_private_record_present', true);
  else
    if new.encrypted_payload is not distinct from old.encrypted_payload
       and new.nonce is not distinct from old.nonce
       and new.auth_tag is not distinct from old.auth_tag
       and new.key_version is not distinct from old.key_version
       and new.encryption_algorithm is not distinct from old.encryption_algorithm then
      return new;
    end if;
    v_member_id := new.member_id;
    v_tenant_id := new.tenant_id;
    v_change_type := 'update';
    v_old_data := jsonb_build_object('encrypted_private_record_present', true);
    v_new_data := jsonb_build_object('encrypted_private_record_present', true);
  end if;

  insert into public.sports_member_history
    (tenant_id, member_id, changed_by, change_type, old_data, new_data)
  values
    (v_tenant_id, v_member_id, (select auth.uid()), v_change_type, v_old_data, v_new_data);

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
alter function private.capture_encrypted_sports_member_private_history() owner to postgres;
revoke all on function private.capture_encrypted_sports_member_private_history()
from public, anon, authenticated, service_role;

drop trigger if exists sports_member_private_encrypted_audit_history
on private.sports_member_private;
create trigger sports_member_private_encrypted_audit_history
after insert or update or delete on private.sports_member_private
for each row execute function private.capture_encrypted_sports_member_private_history();

commit;
