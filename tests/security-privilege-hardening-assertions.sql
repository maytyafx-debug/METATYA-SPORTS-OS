\set ON_ERROR_STOP on

do $$
declare
  v_table text;
  v_tables text[] := array[
    'public.sports_coach_profiles',
    'public.sports_referee_profiles',
    'public.sports_specialist_profile_history'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(v_table) is null then
      raise exception 'Expected table missing: %', v_table;
    end if;
    if not coalesce((
      select c.relrowsecurity
      from pg_class c
      where c.oid = to_regclass(v_table)
    ), false) then
      raise exception 'RLS unexpectedly disabled: %', v_table;
    end if;
    if has_table_privilege('authenticated', v_table, 'TRUNCATE') then
      raise exception 'authenticated retains TRUNCATE: %', v_table;
    end if;
  end loop;

  if has_table_privilege('authenticated','public.sports_coach_profiles','SELECT') is false
     or has_table_privilege('authenticated','public.sports_coach_profiles','INSERT') is false
     or has_table_privilege('authenticated','public.sports_coach_profiles','UPDATE') is false then
    raise exception 'Expected coach profile CRUD grants changed unexpectedly';
  end if;

  if has_table_privilege('authenticated','public.sports_referee_profiles','SELECT') is false
     or has_table_privilege('authenticated','public.sports_referee_profiles','INSERT') is false
     or has_table_privilege('authenticated','public.sports_referee_profiles','UPDATE') is false then
    raise exception 'Expected referee profile CRUD grants changed unexpectedly';
  end if;

  if has_table_privilege('authenticated','public.sports_specialist_profile_history','DELETE') then
    raise exception 'authenticated retains DELETE on append-only specialist history';
  end if;
  if has_table_privilege('authenticated','public.sports_specialist_profile_history','SELECT') is false
     or has_table_privilege('authenticated','public.sports_specialist_profile_history','INSERT') is false then
    raise exception 'Expected specialist history read/insert grants changed unexpectedly';
  end if;
end
$$;

\echo 'Specialist profile TRUNCATE and history DELETE privilege assertions passed.'
