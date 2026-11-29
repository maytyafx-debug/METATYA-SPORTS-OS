-- Atomically update an existing specialist's directory, profile and encrypted private envelope.
begin;

create or replace function public.update_sports_specialist_encrypted(
  p_member_id uuid,
  p_tenant_id uuid,
  p_kind text,
  p_full_name text,
  p_sport_type text,
  p_profile jsonb,
  p_encrypted_payload bytea,
  p_nonce bytea,
  p_auth_tag bytea,
  p_key_version smallint,
  p_encryption_algorithm text default 'AES-256-GCM'
)
returns table (member_id uuid, profile_id uuid, profile_type text)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_profile_id uuid;
  v_status text;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.has_active_tenant_role(p_tenant_id, array['owner','admin']::text[]) then
    raise exception 'Active tenant owner or admin role required' using errcode = '42501';
  end if;
  if p_member_id is null or p_kind is null or p_kind not in ('athlete','coach','referee') then
    raise exception 'Invalid member or specialist type' using errcode = '22023';
  end if;
  if p_full_name is null or length(trim(p_full_name)) < 2 or length(trim(p_full_name)) > 150 then
    raise exception 'Invalid full name' using errcode = '22023';
  end if;
  if p_sport_type is not null and length(trim(p_sport_type)) > 100 then
    raise exception 'Invalid sport type' using errcode = '22023';
  end if;
  if p_profile is null or jsonb_typeof(p_profile) <> 'object' then
    raise exception 'Profile payload must be an object' using errcode = '22023';
  end if;
  if p_encryption_algorithm is distinct from 'AES-256-GCM'
     or p_encrypted_payload is null or octet_length(p_encrypted_payload) = 0
     or p_nonce is null or octet_length(p_nonce) <> 12
     or p_auth_tag is null or octet_length(p_auth_tag) <> 16
     or p_key_version is null or p_key_version < 1 then
    raise exception 'Encrypted member-private envelope is invalid' using errcode = '22023';
  end if;

  update public.sports_members
     set full_name = trim(p_full_name),
         sport_type = nullif(trim(p_sport_type), '')
   where id = p_member_id and tenant_id = p_tenant_id;
  if not found then
    raise exception 'Member not found in tenant' using errcode = '42501';
  end if;

  if p_kind = 'athlete' then
    if p_profile - array['code','gender','county','status']::text[] <> '{}'::jsonb then
      raise exception 'Unsupported athlete profile field' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_profile->'code'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'gender'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'county'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'status'),'null') not in ('string','null')
       or length(coalesce(p_profile->>'code','')) > 150
       or length(coalesce(p_profile->>'county','')) > 150
       or (nullif(p_profile->>'gender','') is not null
           and p_profile->>'gender' not in ('female','male','unspecified'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid athlete profile values' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_athlete_profiles
       set athlete_code=v_code, gender=nullif(p_profile->>'gender',''),
           county=nullif(trim(p_profile->>'county'),''),
           membership_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  elsif p_kind = 'coach' then
    if p_profile - array['code','specialty','grade','valid_until','status']::text[] <> '{}'::jsonb then
      raise exception 'Unsupported coach profile field' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_profile->'code'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'specialty'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'grade'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'status'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'valid_until'),'null') not in ('string','null')
       or length(coalesce(p_profile->>'code','')) > 150
       or length(coalesce(p_profile->>'specialty','')) > 150
       or length(coalesce(p_profile->>'grade','')) > 150
       or (nullif(p_profile->>'valid_until','') is not null and
           (length(p_profile->>'valid_until') <> 10
            or substring(p_profile->>'valid_until' from 5 for 1) <> '-'
            or substring(p_profile->>'valid_until' from 8 for 1) <> '-'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid coach profile values' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    insert into public.sports_coach_profiles
      (tenant_id, member_id, coach_code, specialty, coaching_grade, certificate_valid_until, professional_status)
    values
      (p_tenant_id, p_member_id, v_code, nullif(trim(p_profile->>'specialty'), ''),
       nullif(trim(p_profile->>'grade'), ''), nullif(p_profile->>'valid_until','')::date, v_status)
    returning id into v_profile_id;
  else
    if p_profile - array['code','grade','permitted_sports','valid_until','status']::text[] <> '{}'::jsonb then
      raise exception 'Unsupported referee profile field' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_profile->'code'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'grade'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'status'),'null') not in ('string','null')
       or coalesce(jsonb_typeof(p_profile->'valid_until'),'null') not in ('string','null')
       or length(coalesce(p_profile->>'code','')) > 150
       or length(coalesce(p_profile->>'grade','')) > 150
       or (nullif(p_profile->>'valid_until','') is not null and
           (length(p_profile->>'valid_until') <> 10
            or substring(p_profile->>'valid_until' from 5 for 1) <> '-'
            or substring(p_profile->>'valid_until' from 8 for 1) <> '-'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid referee profile values' using errcode = '22023';
    end if;
    if p_profile ? 'permitted_sports' then
      if jsonb_typeof(p_profile->'permitted_sports') <> 'array' then
        raise exception 'permitted_sports must be an array' using errcode = '22023';
      end if;
      if jsonb_array_length(p_profile->'permitted_sports') > 30
         or exists (
           select 1 from jsonb_array_elements(p_profile->'permitted_sports') as e(item)
           where jsonb_typeof(e.item) <> 'string'
              or length(btrim(e.item #>> '{}')) not between 1 and 100
         ) then
        raise exception 'permitted_sports must contain at most 30 strings of 1-100 characters' using errcode = '22023';
      end if;
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    insert into public.sports_referee_profiles
      (tenant_id, member_id, referee_code, referee_grade, permitted_sports, card_valid_until, activity_status)
    values
      (p_tenant_id, p_member_id, v_code, nullif(trim(p_profile->>'grade'), ''),
       coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
       nullif(p_profile->>'valid_until','')::date, v_status)
    returning id into v_profile_id;
  end if;

  if v_profile_id is null then
    raise exception 'Specialist profile not found for member and tenant' using errcode = 'P0002';
  end if;

  insert into private.sports_member_private
    (member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version, encryption_algorithm)
  values
    (p_member_id, p_tenant_id, p_encrypted_payload, p_nonce, p_auth_tag, p_key_version, p_encryption_algorithm)
  on conflict (member_id, tenant_id) do update
    set encrypted_payload=excluded.encrypted_payload,
        nonce=excluded.nonce,
        auth_tag=excluded.auth_tag,
        key_version=excluded.key_version,
        encryption_algorithm=excluded.encryption_algorithm,
        updated_at=now();

  return query select p_member_id, v_profile_id, p_kind;
end;
$$;

alter function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text) owner to postgres;
revoke all on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  to authenticated;
comment on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  is 'Atomically updates a tenant specialist and replaces only its AES-256-GCM encrypted private envelope; accepts no plaintext private fields.';

commit;

                or to_char((p_profile->>'valid_until')::date,'YYYY-MM-DD') <> p_profile->>'valid_until'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid coach profile values' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_coach_profiles
       set coach_code=v_code, specialty=nullif(trim(p_profile->>'specialty'),''),
           coaching_grade=nullif(trim(p_profile->>'grade'),''),
           certificate_valid_until=nullif(p_profile->>'valid_until','')::date,
           professional_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  else
    if p_profile - array['code','grade','permitted_sports','valid_until','status']::text[] <> '{}'::jsonb then
      raise exception 'Unsupported referee profile field' using errcode = '22023';
    end if;
    if p_profile ? 'permitted_sports' and (
      jsonb_typeof(p_profile->'permitted_sports') <> 'array'
      or exists (
        select 1 from jsonb_array_elements(p_profile->'permitted_sports') item
        where jsonb_typeof(item) <> 'string'
      )
    ) then
      raise exception 'permitted_sports must be an array of strings' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_referee_profiles
       set referee_code=v_code, referee_grade=nullif(trim(p_profile->>'grade'),''),
           permitted_sports=coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
           card_valid_until=nullif(p_profile->>'valid_until','')::date,
           activity_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  end if;

  if v_profile_id is null then
    raise exception 'Specialist profile not found for member and tenant' using errcode = 'P0002';
  end if;

  insert into private.sports_member_private
    (member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version, encryption_algorithm)
  values
    (p_member_id, p_tenant_id, p_encrypted_payload, p_nonce, p_auth_tag, p_key_version, p_encryption_algorithm)
  on conflict (member_id, tenant_id) do update
    set encrypted_payload=excluded.encrypted_payload,
        nonce=excluded.nonce,
        auth_tag=excluded.auth_tag,
        key_version=excluded.key_version,
        encryption_algorithm=excluded.encryption_algorithm,
        updated_at=now();

  return query select p_member_id, v_profile_id, p_kind;
end;
$$;

alter function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text) owner to postgres;
revoke all on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  to authenticated;
comment on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  is 'Atomically updates a tenant specialist and replaces only its AES-256-GCM encrypted private envelope; accepts no plaintext private fields.';

commit;

                or to_char((p_profile->>'valid_until')::date,'YYYY-MM-DD') <> p_profile->>'valid_until'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid referee profile values' using errcode = '22023';
    end if;
    if p_profile ? 'permitted_sports' and (
      jsonb_typeof(p_profile->'permitted_sports') <> 'array'
      or jsonb_array_length(p_profile->'permitted_sports') > 30
      or exists (
        select 1 from jsonb_array_elements(p_profile->'permitted_sports') as e(item)
        where jsonb_typeof(e.item) <> 'string'
           or length(btrim(e.item #>> '{}')) not between 1 and 100
      )
    ) then
      raise exception 'permitted_sports must contain at most 30 strings of 1-100 characters' using errcode = '22023';
    end if;
    if p_profile ? 'permitted_sports' and (
      jsonb_typeof(p_profile->'permitted_sports') <> 'array'
      or exists (
        select 1 from jsonb_array_elements(p_profile->'permitted_sports') item
        where jsonb_typeof(item) <> 'string'
      )
    ) then
      raise exception 'permitted_sports must be an array of strings' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_referee_profiles
       set referee_code=v_code, referee_grade=nullif(trim(p_profile->>'grade'),''),
           permitted_sports=coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
           card_valid_until=nullif(p_profile->>'valid_until','')::date,
           activity_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  end if;

  if v_profile_id is null then
    raise exception 'Specialist profile not found for member and tenant' using errcode = 'P0002';
  end if;

  insert into private.sports_member_private
    (member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version, encryption_algorithm)
  values
    (p_member_id, p_tenant_id, p_encrypted_payload, p_nonce, p_auth_tag, p_key_version, p_encryption_algorithm)
  on conflict (member_id, tenant_id) do update
    set encrypted_payload=excluded.encrypted_payload,
        nonce=excluded.nonce,
        auth_tag=excluded.auth_tag,
        key_version=excluded.key_version,
        encryption_algorithm=excluded.encryption_algorithm,
        updated_at=now();

  return query select p_member_id, v_profile_id, p_kind;
end;
$$;

alter function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text) owner to postgres;
revoke all on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  to authenticated;
comment on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  is 'Atomically updates a tenant specialist and replaces only its AES-256-GCM encrypted private envelope; accepts no plaintext private fields.';

commit;

                or to_char((p_profile->>'valid_until')::date,'YYYY-MM-DD') <> p_profile->>'valid_until'))
       or coalesce(nullif(p_profile->>'status',''),'active')
           not in ('pending','active','inactive','suspended','expired') then
      raise exception 'Invalid coach profile values' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_coach_profiles
       set coach_code=v_code, specialty=nullif(trim(p_profile->>'specialty'),''),
           coaching_grade=nullif(trim(p_profile->>'grade'),''),
           certificate_valid_until=nullif(p_profile->>'valid_until','')::date,
           professional_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  else
    if p_profile - array['code','grade','permitted_sports','valid_until','status']::text[] <> '{}'::jsonb then
      raise exception 'Unsupported referee profile field' using errcode = '22023';
    end if;
    if p_profile ? 'permitted_sports' and (
      jsonb_typeof(p_profile->'permitted_sports') <> 'array'
      or exists (
        select 1 from jsonb_array_elements(p_profile->'permitted_sports') item
        where jsonb_typeof(item) <> 'string'
      )
    ) then
      raise exception 'permitted_sports must be an array of strings' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(p_profile->>'status',''), 'active');
    v_code := nullif(trim(p_profile->>'code'), '');
    update public.sports_referee_profiles
       set referee_code=v_code, referee_grade=nullif(trim(p_profile->>'grade'),''),
           permitted_sports=coalesce(array(select jsonb_array_elements_text(coalesce(p_profile->'permitted_sports','[]'::jsonb))), '{}'),
           card_valid_until=nullif(p_profile->>'valid_until','')::date,
           activity_status=v_status
     where member_id=p_member_id and tenant_id=p_tenant_id
     returning id into v_profile_id;
  end if;

  if v_profile_id is null then
    raise exception 'Specialist profile not found for member and tenant' using errcode = 'P0002';
  end if;

  insert into private.sports_member_private
    (member_id, tenant_id, encrypted_payload, nonce, auth_tag, key_version, encryption_algorithm)
  values
    (p_member_id, p_tenant_id, p_encrypted_payload, p_nonce, p_auth_tag, p_key_version, p_encryption_algorithm)
  on conflict (member_id, tenant_id) do update
    set encrypted_payload=excluded.encrypted_payload,
        nonce=excluded.nonce,
        auth_tag=excluded.auth_tag,
        key_version=excluded.key_version,
        encryption_algorithm=excluded.encryption_algorithm,
        updated_at=now();

  return query select p_member_id, v_profile_id, p_kind;
end;
$$;

alter function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text) owner to postgres;
revoke all on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  to authenticated;
comment on function public.update_sports_specialist_encrypted(uuid,uuid,text,text,text,jsonb,bytea,bytea,bytea,smallint,text)
  is 'Atomically updates a tenant specialist and replaces only its AES-256-GCM encrypted private envelope; accepts no plaintext private fields.';

commit;
