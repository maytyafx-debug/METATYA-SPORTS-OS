-- READ-ONLY live-schema reconciliation preflight.
-- Safe for inspection: SELECT-only; no DDL, DML, GRANT/REVOKE, or migration-ledger writes.
-- Review output before drafting any forward migration. Never paste private member values into logs.

-- 1) Historical migration ledger presence (absence is evidence, not permission to replay).
WITH expected(version) AS (
  VALUES
    ('20261119120000'),
    ('20261119150000'),
    ('20261119180000'),
    ('20261119200000')
)
SELECT e.version,
       (m.version IS NOT NULL) AS present_in_live_ledger
FROM expected e
LEFT JOIN supabase_migrations.schema_migrations m
  ON m.version = e.version
ORDER BY e.version;

-- 2) Required/known-missing relations.
WITH expected(schema_name, table_name, purpose) AS (
  VALUES
    ('private', 'sports_member_private', 'member private-data sidecar'),
    ('public', 'sports_member_history', 'member history'),
    ('public', 'sports_volleyball_teams', 'volleyball teams'),
    ('public', 'sports_volleyball_team_members', 'volleyball team membership'),
    ('public', 'sports_volleyball_competitions', 'volleyball competitions'),
    ('public', 'sports_volleyball_competition_teams', 'competition entries'),
    ('public', 'sports_volleyball_matches', 'matches'),
    ('public', 'sports_volleyball_match_officials', 'match officials'),
    ('public', 'sports_volleyball_match_sets', 'match sets'),
    ('public', 'sports_volleyball_match_rosters', 'match rosters'),
    ('public', 'sports_volleyball_result_audit', 'result audit')
)
SELECT e.schema_name, e.table_name, e.purpose,
       (c.oid IS NOT NULL) AS relation_exists,
       CASE WHEN c.oid IS NULL THEN NULL
            ELSE c.relrowsecurity END AS rls_enabled,
       CASE WHEN c.oid IS NULL THEN NULL
            ELSE c.relforcerowsecurity END AS force_rls
FROM expected e
LEFT JOIN pg_namespace n ON n.nspname = e.schema_name
LEFT JOIN pg_class c ON c.relnamespace = n.oid
                    AND c.relname = e.table_name
                    AND c.relkind IN ('r','p')
ORDER BY e.schema_name, e.table_name;

-- 3) Current member-history policies and client table privileges.
SELECT schemaname, tablename, policyname, permissive, roles,
       cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'sports_member_history'
ORDER BY policyname;

SELECT
  has_table_privilege('anon', 'public.sports_member_history', 'SELECT') AS anon_select,
  has_table_privilege('anon', 'public.sports_member_history', 'INSERT') AS anon_insert,
  has_table_privilege('anon', 'public.sports_member_history', 'UPDATE') AS anon_update,
  has_table_privilege('anon', 'public.sports_member_history', 'DELETE') AS anon_delete,
  has_table_privilege('authenticated', 'public.sports_member_history', 'SELECT') AS authenticated_select,
  has_table_privilege('authenticated', 'public.sports_member_history', 'INSERT') AS authenticated_insert,
  has_table_privilege('authenticated', 'public.sports_member_history', 'UPDATE') AS authenticated_update,
  has_table_privilege('authenticated', 'public.sports_member_history', 'DELETE') AS authenticated_delete;

-- 4) Member-sensitive column privileges; output contains privilege booleans only.
SELECT
  grantee,
  privilege_type,
  column_name
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name = 'sports_members'
  AND grantee IN ('anon', 'authenticated')
  AND column_name IN ('phone', 'birth_date', 'membership_number', 'category')
ORDER BY grantee, column_name, privilege_type;

-- 5) Relevant tenant immutability and audit triggers.
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       t.tgname AS trigger_name,
       pg_get_triggerdef(t.oid, true) AS trigger_definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND c.relname IN (
    'sports_members',
    'sports_tenant_memberships',
    'sports_events',
    'sports_results',
    'sports_member_history'
  )
ORDER BY n.nspname, c.relname, t.tgname;

-- 6) Helper/function security metadata; definitions are shown for review.
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_userbyid(p.proowner) AS owner_name,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'private')
  AND p.proname IN (
    'has_active_tenant_role',
    'sports_prevent_tenant_change',
    'sports_members_audit_history',
    'sports_member_private_audit_history'
  )
ORDER BY n.nspname, p.proname;

-- 7) Tenant and membership invariant counts only (no personal identifiers).
SELECT
  (SELECT count(*) FROM public.sports_tenants) AS tenant_count,
  (SELECT count(*) FROM public.sports_tenant_memberships) AS membership_count,
  (SELECT count(*) FROM public.sports_members) AS member_count,
  (SELECT count(*) FROM public.sports_member_history) AS member_history_count;

-- END: This file intentionally contains no write statements.
