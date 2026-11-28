-- Restrict legacy plaintext athlete fields to the encrypted private-data boundary.
-- The columns are retained for a separately reviewed encrypted cutover; this migration
-- changes privileges only and does not read, rewrite, delete, or backfill member data.
begin;

revoke all privileges on table public.sports_athlete_profiles
  from public, anon, authenticated, service_role;

-- Clear any independent column-level grants, including grants inherited from
-- earlier schema revisions, before restoring the minimal non-private contract.
do $acl$
declare
  v_column record;
begin
  for v_column in
    select a.attname
    from pg_attribute a
    where a.attrelid = 'public.sports_athlete_profiles'::regclass
      and a.attnum > 0
      and not a.attisdropped
  loop
    execute format(
      'revoke all privileges (%I) on table public.sports_athlete_profiles from public, anon, authenticated, service_role',
      v_column.attname
    );
  end loop;
end;
$acl$;

-- Authenticated access remains tenant-scoped by the existing owner/admin RLS
-- policy. Private phone, birth_date and membership_number remain inaccessible
-- through direct PostgREST table queries.
grant select (
  id, tenant_id, member_id, athlete_code, gender, county,
  membership_status, created_at, updated_at
) on table public.sports_athlete_profiles to authenticated;

grant insert (
  tenant_id, member_id, athlete_code, gender, county, membership_status
) on table public.sports_athlete_profiles to authenticated;

grant update (
  athlete_code, gender, county, membership_status
) on table public.sports_athlete_profiles to authenticated;

-- Historical snapshots may predate the redaction trigger and can still contain
-- plaintext private fields. Deny direct table access until a separately approved
-- historical cleanup and a safe, redacted history-read path are implemented.
revoke all privileges on table public.sports_specialist_profile_history
  from public, anon, authenticated, service_role;

do $history_acl$
declare
  v_column record;
begin
  for v_column in
    select a.attname
    from pg_attribute a
    where a.attrelid = 'public.sports_specialist_profile_history'::regclass
      and a.attnum > 0
      and not a.attisdropped
  loop
    execute format(
      'revoke all privileges (%I) on table public.sports_specialist_profile_history from public, anon, authenticated, service_role',
      v_column.attname
    );
  end loop;
end;
$history_acl$;

comment on table public.sports_athlete_profiles is
  'Tenant-scoped athlete metadata. Legacy phone, birth_date and membership_number columns are retained but not directly accessible to client roles; private data is served through the encrypted member-private API.';

comment on table public.sports_specialist_profile_history is
  'Specialist audit history is not directly readable until legacy plaintext snapshots are reviewed and safely redacted.';

commit;
