\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists storage;
create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create or replace function public.rls_auto_enable() returns event_trigger
language plpgsql as $$ begin null; end $$;
create table if not exists storage.buckets(
 id text primary key,name text not null,public boolean not null default false,
 file_size_limit bigint,allowed_mime_types text[]
);
create table if not exists storage.objects(
 id uuid primary key default gen_random_uuid(),
 bucket_id text not null references storage.buckets(id),
 name text not null,
 owner uuid,
 metadata jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(bucket_id,name)
);
create or replace function storage.foldername(p_name text)
returns text[] language sql immutable
as $$ select coalesce((string_to_array(p_name,'/'))[1:greatest(array_length(string_to_array(p_name,'/'),1)-1,0)],'{}'::text[]) $$;
grant usage on schema public,auth,storage to anon,authenticated,service_role;
grant select on auth.users to authenticated,service_role;
alter default privileges in schema public grant all on tables to public,anon,authenticated;
