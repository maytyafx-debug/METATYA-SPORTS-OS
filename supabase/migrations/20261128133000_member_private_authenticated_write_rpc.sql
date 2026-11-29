-- Authenticated, tenant-scoped write boundary for encrypted member-private envelopes.
-- Application encryption remains in the Node.js server runtime. This RPC accepts
-- ciphertext only and derives the audit actor from auth.uid().
begin;

-- Public API schema wrapper: PostgREST exposes public by default; the table remains private.
create or replace function public.upsert_sports_member_private_envelope(
  p_tenant_id uuid,
  p_member_id uuid,
  p_encrypted_payload bytea,
  p_nonce bytea,
  p_auth_tag bytea,
  p_key_version smallint,
  p_encryption_algorithm text default 'AES-256-GCM'
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_actor_id uuid;
begin
  v_actor_id := auth.uid();
  if v_actor_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  if not private.has_active_tenant_role(p_tenant_id, array['owner', 'admin']::text[]) then
    raise exception 'Active tenant owner or admin role is required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.sports_members m
    where m.id = p_member_id and m.tenant_id = p_tenant_id
  ) then
    raise exception 'Member does not belong to the authorized tenant' using errcode = '42501';
  end if;

  if p_encryption_algorithm is distinct from 'AES-256-GCM'
     or p_encrypted_payload is null or octet_length(p_encrypted_payload) = 0
     or p_nonce is null or octet_length(p_nonce) <> 12
     or p_auth_tag is null or octet_length(p_auth_tag) <> 16
     or p_key_version is null or p_key_version < 1 then
    raise exception 'Encrypted member-private envelope is invalid' using errcode = '22023';
  end if;

  insert into private.sports_member_private (
    member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version, encryption_algorithm
  ) values (
    p_member_id, p_tenant_id, p_encrypted_payload, p_nonce, p_auth_tag, p_key_version, p_encryption_algorithm
  )
  on conflict (member_id, tenant_id) do update
    set encrypted_payload = excluded.encrypted_payload,
        nonce = excluded.nonce,
        auth_tag = excluded.auth_tag,
        key_version = excluded.key_version,
        encryption_algorithm = excluded.encryption_algorithm,
        updated_at = now();
end;
$$;

alter function public.upsert_sports_member_private_envelope(uuid, uuid, bytea, bytea, bytea, smallint, text) owner to postgres;
revoke all on function public.upsert_sports_member_private_envelope(uuid, uuid, bytea, bytea, bytea, smallint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.upsert_sports_member_private_envelope(uuid, uuid, bytea, bytea, bytea, smallint, text)
  to authenticated;
comment on function public.upsert_sports_member_private_envelope(uuid, uuid, bytea, bytea, bytea, smallint, text)
  is 'Stores an AEAD envelope in the private schema after deriving actor identity and validating active owner/admin tenant membership.';

create or replace function public.get_sports_member_private_envelope(
  p_tenant_id uuid,
  p_member_id uuid
)
returns table (
  encrypted_payload bytea,
  nonce bytea,
  auth_tag bytea,
  key_version smallint,
  encryption_algorithm text
)
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if not private.has_active_tenant_role(p_tenant_id, array['owner', 'admin']::text[]) then
    raise exception 'Active tenant owner or admin role is required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.sports_members m
    where m.id = p_member_id and m.tenant_id = p_tenant_id
  ) then
    raise exception 'Member does not belong to the authorized tenant' using errcode = '42501';
  end if;

  return query
    select s.encrypted_payload, s.nonce, s.auth_tag, s.key_version, s.encryption_algorithm
    from private.sports_member_private s
    where s.tenant_id = p_tenant_id and s.member_id = p_member_id;
end;
$$;

alter function public.get_sports_member_private_envelope(uuid, uuid) owner to postgres;
revoke all on function public.get_sports_member_private_envelope(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_sports_member_private_envelope(uuid, uuid) to authenticated;
comment on function public.get_sports_member_private_envelope(uuid, uuid)
  is 'Returns an encrypted member-private envelope only to an active owner/admin of the same tenant; decryption remains server-side.';

commit;
