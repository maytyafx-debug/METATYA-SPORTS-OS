\set ON_ERROR_STOP on
do $$
declare
  v_rls boolean;
begin
  select relrowsecurity into v_rls
  from pg_class
  where oid = 'public.sports_hall_of_fame'::regclass;
  if not coalesce(v_rls, false) then
    raise exception 'Hall of Fame table must have RLS enabled';
  end if;
  if not has_column_privilege('anon', 'public.sports_hall_of_fame', 'athlete_name', 'SELECT')
     or not has_column_privilege('anon', 'public.sports_hall_of_fame', 'status', 'SELECT')
     or has_column_privilege('anon', 'public.sports_hall_of_fame', 'document_url', 'SELECT')
     or has_column_privilege('anon', 'public.sports_hall_of_fame', 'consent_status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'document_url', 'SELECT') then
    raise exception 'Hall of Fame public and manager column grants are not least-privilege';
  end if;
  if not has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'athlete_name', 'INSERT')
     or not has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'status', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'approved_by', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'approved_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'document_url', 'UPDATE')
     or has_column_privilege('authenticated', 'public.sports_hall_of_fame', 'athlete_name', 'UPDATE') then
    raise exception 'Hall of Fame manager write grants are not least-privilege';
  end if;
  if not has_table_privilege('service_role', 'public.sports_hall_of_fame', 'SELECT')
     or not has_table_privilege('service_role', 'public.sports_hall_of_fame', 'INSERT')
     or not has_table_privilege('service_role', 'public.sports_hall_of_fame', 'UPDATE') then
    raise exception 'Server service role is missing the required table privileges';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='sports_hall_of_fame' and column_name='consent_status')
     or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='sports_hall_of_fame' and column_name='minor_subject')
     or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='sports_hall_of_fame' and column_name='guardian_consent_confirmed') then
    raise exception 'Hall of Fame consent and guardian fields are required';
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.sports_hall_of_fame'::regclass and conname='sports_hall_of_fame_minor_consent_check')
     or not exists (select 1 from pg_constraint where conrelid='public.sports_hall_of_fame'::regclass and conname='sports_hall_of_fame_public_consent_check') then
    raise exception 'Hall of Fame guardian and publication consent constraints are required';
  end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'sports_hall_of_fame'
      and indexname = 'sports_hall_of_fame_public_tenant_date_idx'
  ) then
    raise exception 'Approved public listing index is missing';
  end if;
end $$;
\echo 'Hall of Fame isolated schema and privilege assertions passed.'
