-- PROPOSAL ONLY — not a production migration.
-- Purpose: remove non-RLS-governed destructive/maintenance privileges from ordinary roles.
-- Scope is limited to sports tables confirmed by the 2026-11-24 live ACL audit.
-- Apply only in an isolated replay after reviewing the complete migration chain.

begin;

do $$
declare
  v_table text;
  v_tables text[] := array[
    'public.sports_coach_profiles',
    'public.sports_referee_profiles',
    'public.sports_specialist_profile_history',
    'public.sports_member_history'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(v_table) is null then
      raise exception 'Required table is missing: %', v_table;
    end if;
    if not coalesce((
      select c.relrowsecurity
      from pg_class c
      where c.oid = to_regclass(v_table)
    ), false) then
      raise exception 'RLS must be enabled before privilege hardening: %', v_table;
    end if;
  end loop;
end
$$;

-- PostgreSQL TRUNCATE bypasses row-level policies. Keep ordinary authenticated
-- users on the existing RLS-governed CRUD paths for these profile tables.
revoke truncate on table
  public.sports_coach_profiles,
  public.sports_referee_profiles,
  public.sports_specialist_profile_history
from authenticated;

-- Member history is append/read-only for tenant administrators under its
-- existing RLS policies. Anonymous users have no approved access contract.
revoke all privileges on table public.sports_member_history from anon;
revoke update, delete, truncate, references, trigger, maintain
  on table public.sports_member_history
  from authenticated;

-- Preserve authenticated SELECT for the existing tenant-admin read policy.
-- Do not grant direct INSERT: history writes remain server/trigger controlled.
grant select on table public.sports_member_history to authenticated;
revoke insert on table public.sports_member_history from authenticated;

-- No role or policy definitions are changed.

commit;
