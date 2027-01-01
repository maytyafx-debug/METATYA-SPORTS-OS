\set ON_ERROR_STOP on
create extension if not exists pgcrypto;

do $$
begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$$;

-- Supabase local already owns auth.users, auth.uid(), storage.objects and storage.buckets.
-- Never shadow or recreate managed Supabase schemas in the migration replay bootstrap.
create or replace function public.rls_auto_enable() returns event_trigger
language plpgsql as $$ begin null; end $$;

grant usage on schema public,auth,storage to anon,authenticated,service_role;
grant select on auth.users to authenticated,service_role;
alter default privileges in schema public grant all on tables to public,anon,authenticated;

-- Supabase Storage protects object metadata with RLS; mirror that in CI.
alter table storage.objects enable row level security;
