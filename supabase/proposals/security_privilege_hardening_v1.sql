-- PROPOSAL ONLY — not a production migration.
-- Purpose: remove non-RLS-governed TRUNCATE access from ordinary authenticated users.
-- Scope is deliberately limited to the three tables confirmed by the 2026-11-24 live ACL audit.
-- Apply only in an isolated replay after reviewing the complete migration chain.

begin;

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

revoke truncate on table
  public.sports_coach_profiles,
  public.sports_referee_profiles,
  public.sports_specialist_profile_history
from authenticated;

-- Specialist history is append-only at the table privilege layer as well as RLS.
revoke delete on table public.sports_specialist_profile_history from authenticated;

commit;
