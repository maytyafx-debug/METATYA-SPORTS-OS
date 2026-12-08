-- Tighten the legacy volleyball assignment boundary while the shared
-- member-first assignment RPC is being introduced.
-- Additive/security-only: existing assignment rows are preserved.
begin;

create or replace function public.sports_volleyball_validate_official()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_member_id uuid;
  v_member_status text;
  v_membership_role text;
  v_profile_status text;
begin
  -- Resolve the selected auth account through the canonical tenant-scoped
  -- member-account bridge. Never treat a caller-supplied user_id as identity.
  select a.member_id
    into v_member_id
  from public.sports_member_accounts a
  where a.tenant_id = new.tenant_id
    and a.user_id = new.user_id;

  if not found then
    raise exception 'official account must have one verified member link in this tenant'
      using errcode = '23514';
  end if;

  select m.status
    into v_member_status
  from public.sports_members m
  where m.id = v_member_id
    and m.tenant_id = new.tenant_id
  for key share;

  if not found or v_member_status <> 'active' then
    raise exception 'official member must be active in this tenant'
      using errcode = '23514';
  end if;

  select tm.role
    into v_membership_role
  from public.sports_tenant_memberships tm
  where tm.tenant_id = new.tenant_id
    and tm.user_id = new.user_id
    and tm.status = 'active'
  for key share;

  if not found then
    raise exception 'official account must be an active tenant member'
      using errcode = '23514';
  end if;

  if new.official_role = 'scorer' then
    if v_membership_role not in ('referee', 'staff') then
      raise exception 'scorer must have active referee or staff membership'
        using errcode = '23514';
    end if;
  else
    if v_membership_role <> 'referee' then
      raise exception 'match official must have active referee membership'
        using errcode = '23514';
    end if;

    select rp.activity_status
      into v_profile_status
    from public.sports_referee_profiles rp
    where rp.tenant_id = new.tenant_id
      and rp.member_id = v_member_id
    for key share;

    if not found or v_profile_status <> 'active' then
      raise exception 'match referee must have an active referee profile'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.sports_volleyball_validate_official()
  from public, anon, authenticated;

-- Align direct PostgREST writes with the API's existing owner/admin boundary.
drop policy if exists volleyball_officials_insert
  on public.sports_volleyball_match_officials;
create policy volleyball_officials_insert
on public.sports_volleyball_match_officials
for insert to authenticated
with check (
  (select private.has_active_tenant_role(tenant_id, array['owner','admin']::text[]))
);

drop policy if exists volleyball_officials_update
  on public.sports_volleyball_match_officials;
create policy volleyball_officials_update
on public.sports_volleyball_match_officials
for update to authenticated
using (
  (select private.has_active_tenant_role(tenant_id, array['owner','admin']::text[]))
)
with check (
  (select private.has_active_tenant_role(tenant_id, array['owner','admin']::text[]))
);

commit;
