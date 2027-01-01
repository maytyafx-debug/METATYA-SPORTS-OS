\set ON_ERROR_STOP on

-- Supabase local provisions and owns auth/storage schemas and roles.
-- Keep this compatibility bootstrap limited to the historical helper expected by
-- an older migration; never modify managed auth/storage objects or grants.
create extension if not exists pgcrypto;

create or replace function public.rls_auto_enable() returns event_trigger
language plpgsql as $$ begin null; end $$;
