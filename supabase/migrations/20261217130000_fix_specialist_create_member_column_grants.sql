-- Align specialist creation with the column-level grants on sports_members.
-- Phone data is intentionally excluded from this insert; specialist registration
-- does not collect it and managers no longer have direct write access to that column.
-- Keep the RPC signature stable for existing API callers.

create or replace function public.create_sports_specialist(
  p_tenant_id uuid,
  p_kind text,
  p_full_name text,
  p_phone text,
  p_sport_type text,
  p_profile jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_member_id uuid;
  v_profile_id uuid;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_kind not in ('athlete','coach','referee') then
    raise exception 'Invalid specialist type';
  end if;
  if p_full_name is null or length(trim(p_full_name)) < 2 or length(trim(p_full_name)) > 150 then
    raise exception 'Invalid full name';
  end if;
  if not exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = p_tenant_id and tm.user_id = v_user_id
      and tm.status = 'active' and tm.role in ('owner','admin')
  ) then
    raise exception 'Forbidden';
  end if;

  -- sports_members grants intentionally allow only tenant_id, full_name and sport_type
  -- (plus the later explicitly granted manager fields). Do not touch phone here.
  insert into public.sports_members (tenant_id, full_name, sport_type)
  values (p_tenant_id, trim(p_full_name), nullif(trim(p_sport_type), ''))
  returning id into v_member_id;

  if p_kind = 'athlete' then
    insert into public.sports_athlete_profiles
      (tenant_id, member_id, athlete_code, gender, county, membership_status)
    values
      (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
       nullif(p_profile->>'gender',''),
       nullif(trim(p_profile->>'county'), ''),
       coalesce(nullif(p_profile->>'status',''), 'active'))
    returning id into v_profile_id;
  elsif p_kind = 'coach' then
    insert into public.sports_coach_profiles
      (tenant_id, member_id, coach_code, specialty, coaching_grade, certificate_valid_until, professional_status)
    values
      (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
       nullif(trim(p_profile->>'specialty'), ''),
       nullif(trim(p_profile->>'grade'), ''),
       nullif(p_profile->>'valid_until','')::date,
       coalesce(nullif(p_profile->>'status',''), 'pending'))
    returning id into v_profile_id;
  else
    insert into public.sports_referee_profiles
      (tenant_id, member_id, referee_code, referee_grade, permitted_sports, card_valid_until, activity_status)
    values
      (p_tenant_id, v_member_id, nullif(trim(p_profile->>'code'), ''),
       nullif(trim(p_profile->>'grade'), ''),
       coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
       nullif(p_profile->>'valid_until','')::date,
       coalesce(nullif(p_profile->>'status',''), 'pending'))
    returning id into v_profile_id;
  end if;

  return v_profile_id;
end;
$$;

revoke all on function public.create_sports_specialist(uuid,text,text,text,text,jsonb) from public;
grant execute on function public.create_sports_specialist(uuid,text,text,text,text,jsonb) to authenticated;
