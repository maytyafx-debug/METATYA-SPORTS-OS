-- Applied to live project megbqtoihsuouiaxpifl as add_sports_content_revisions_and_update_fn (version 20261213213916).
-- Additive only: new table, index, RLS, and function. No existing table is altered.

create table if not exists public.sports_content_revisions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.sports_tenants(id),
  entity_type text not null check (entity_type in ('event','result')),
  entity_id uuid not null,
  changed_by uuid not null,
  previous_data jsonb not null,
  new_data jsonb not null,
  reason text not null check (length(btrim(reason)) >= 3),
  created_at timestamptz not null default now()
);

create index if not exists sports_content_revisions_entity_idx on public.sports_content_revisions (tenant_id, entity_type, entity_id, created_at);

alter table public.sports_content_revisions enable row level security;
revoke all on table public.sports_content_revisions from anon, authenticated;

create or replace function public.update_sports_content(
  p_tenant_slug text,
  p_entity_type text,
  p_entity_id uuid,
  p_changes jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_allowed boolean;
  v_prev jsonb;
  v_new jsonb;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason required' using errcode = '22023';
  end if;

  select t.id into v_tenant from public.sports_tenants t where t.slug = p_tenant_slug and t.status = 'active';
  if v_tenant is null then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;

  select exists (
    select 1 from public.sports_tenant_memberships m
    where m.tenant_id = v_tenant and m.user_id = v_uid and m.status = 'active' and m.role in ('owner','admin')
  ) into v_allowed;
  if not v_allowed then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_entity_type = 'event' then
    select jsonb_build_object('title', e.title, 'event_date', e.event_date, 'sport_type', e.sport_type, 'location', e.location, 'is_public', e.is_public)
      into v_prev from public.sports_events e where e.id = p_entity_id and e.tenant_id = v_tenant for update;
    if v_prev is null then raise exception 'not found' using errcode = 'P0002'; end if;

    update public.sports_events e set
      title = coalesce(p_changes->>'title', e.title),
      event_date = coalesce((p_changes->>'event_date')::timestamptz, e.event_date),
      sport_type = coalesce(p_changes->>'sport_type', e.sport_type),
      location = coalesce(p_changes->>'location', e.location),
      is_public = coalesce((p_changes->>'is_public')::boolean, e.is_public)
    where e.id = p_entity_id and e.tenant_id = v_tenant;

    select jsonb_build_object('title', e.title, 'event_date', e.event_date, 'sport_type', e.sport_type, 'location', e.location, 'is_public', e.is_public)
      into v_new from public.sports_events e where e.id = p_entity_id;

  elsif p_entity_type = 'result' then
    select jsonb_build_object('score', r.score, 'rank', r.rank, 'is_public', r.is_public)
      into v_prev from public.sports_results r where r.id = p_entity_id and r.tenant_id = v_tenant for update;
    if v_prev is null then raise exception 'not found' using errcode = 'P0002'; end if;

    update public.sports_results r set
      score = coalesce((p_changes->>'score')::numeric, r.score),
      rank = coalesce((p_changes->>'rank')::integer, r.rank),
      is_public = coalesce((p_changes->>'is_public')::boolean, r.is_public)
    where r.id = p_entity_id and r.tenant_id = v_tenant;

    select jsonb_build_object('score', r.score, 'rank', r.rank, 'is_public', r.is_public)
      into v_new from public.sports_results r where r.id = p_entity_id;

  else
    raise exception 'unsupported entity type' using errcode = '22023';
  end if;

  insert into public.sports_content_revisions (tenant_id, entity_type, entity_id, changed_by, previous_data, new_data, reason)
  values (v_tenant, p_entity_type, p_entity_id, v_uid, v_prev, v_new, btrim(p_reason));

  return jsonb_build_object('ok', true, 'previous', v_prev, 'new', v_new);
end;
$$;

revoke execute on function public.update_sports_content(text,text,uuid,jsonb,text) from public, anon;
grant execute on function public.update_sports_content(text,text,uuid,jsonb,text) to authenticated;
