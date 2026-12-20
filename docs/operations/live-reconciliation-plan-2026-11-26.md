# Live reconciliation plan — 2026-11-26

Status: **planning only; not approved for production execution**.

Project: `megbqtoihsuouiaxpifl`  
Tenant: `ilam-sports-board`  
Related PRs: #24 (integration), #34 (historical source recovery)

## Evidence captured from the live database (read-only)

- Supabase project is `ACTIVE_HEALTHY`, PostgreSQL 17.11.
- Live migration ledger contains 48 rows.
- The following four repository migrations are absent from the live ledger and their principal objects are absent from the live schema:
  - `20261119120000_sports_tenant_security_alignment.sql`
  - `20261119150000_sports_member_history_hardening.sql`
  - `20261119180000_010_volleyball_operational_module.sql`
  - `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
- `private.has_active_tenant_role(uuid,text[])` is absent.
- `public.sports_member_private` is absent.
- No `public.sports_volleyball_*` tables are present.
- `sports_member_history` exists. Its current SELECT and INSERT policies directly check active tenant membership; no history audit or append-only triggers were found.
- `sports_members` has the composite unique key `(id, tenant_id)`, needed by the proposed private-data FK.
- Aggregate-only data check: six member rows; two have a non-null phone; none have a non-null birth_date. No personal values were queried.
- Existing membership role constraint already permits exactly `owner/admin/referee/coach/staff/member`. Existing live membership rows are three active admins and one active member. Do not rewrite role data merely to recreate an equivalent CHECK constraint.
- Existing `sports_members_tenant_immutable` trigger exists. Do not assume this proves the broader tenant-security migration was applied.

## Dependency order

The source comments and object references establish this order:

1. `20261119120000_sports_tenant_security_alignment.sql`
   - Creates private schema/helper and private member data table.
   - Copies non-null phone/birth_date values from the general member table.
   - Replaces several RLS policies and column/table grants.
   - Adds tenant immutability and last-active-owner protections.
2. `20261119150000_sports_member_history_hardening.sql`
   - Depends on the private role helper from step 1.
   - Replaces member-history policies and grants; creates two indexes.
3. `20261119180000_010_volleyball_operational_module.sql`
   - Depends on the private role helper.
   - Creates tenant-scoped Volleyball operational tables, policies, triggers and transactional score/review RPCs.
4. `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
   - Depends on the private member table and history hardening.
   - Removes remaining sensitive-column grants and adds member/private-data audit triggers and append-only history protection.

Never insert synthetic rows into `supabase_migrations.schema_migrations` to make these appear applied. Never replay these historical files directly against production merely because their versions are absent.

## Required preflight before a forward reconciliation migration

1. Take a fresh database backup and perform a restore drill into an isolated project. Record backup timestamp, restore completion, and object/data comparison.
2. Compare the complete current definitions of all affected tables, columns, constraints, indexes, policies, triggers, functions, grants and default privileges against the exact expected post-migration state.
3. Inspect all current policies on `sports_tenants`, `sports_tenant_memberships`, `sports_members`, `sports_events`, `sports_results`, and `sports_member_history`; the historical migration drops only selected policy names and may leave differently named policies in place.
4. Confirm all API and UI query/write paths against the final column grants. In particular, verify member creation and update flows that use `membership_number`, `category`, `status`, and the private phone/birth-date fields.
5. Review the private-data backfill for duplicate/conflicting rows and prove row counts before/after; use a transaction and explicit reconciliation rules rather than silently overwriting existing private records.
6. Review the owner-protection trigger for concurrent owner changes and verify at least one active owner remains under concurrent update/delete tests.
7. Verify trigger function ownership and RLS bypass semantics for security-definer audit triggers, including whether the trigger owner can insert into `sports_member_history` after the table is forced under RLS and service-role privileges are narrowed.
8. Confirm the Volleyball schema and RPC signatures against the application code, then add negative tests for cross-tenant identifiers, inactive memberships, unauthorized officials/rosters, invalid set scores, duplicate submissions, and unauthorized result decisions.
9. Verify all `SECURITY DEFINER` functions have fixed safe search paths and exact intended EXECUTE ACLs. Preserve intentional public read/submission RPCs only after negative tests confirm tenant/publication/consent/rate-limit checks.
10. Build a new, forward-only, idempotent reconciliation migration based on the observed live schema, not a blind replay. It must fail closed if preconditions differ, avoid destructive policy/grant assumptions, and produce explicit assertions for the expected final state.
11. Run the full migration replay and security assertions in an isolated database, followed by CI and authenticated/public browser acceptance tests.
12. Only after independent review and explicit operational approval may any production migration be considered.

## Known cautions in the historical source set

- The first migration replaces policies and table/column privileges across core tenant tables. This is a broad authorization change, not a trivial additive schema patch.
- The first migration creates a member-private backfill with `ON CONFLICT DO NOTHING`; existing conflicting private rows need explicit comparison before any forward copy.
- The first migration grants authenticated delete on `sports_members`; the final migration later revokes it. The intended final state must be tested as a whole, not inferred from an intermediate migration.
- The final migration narrows history-table writes and adds security-definer audit triggers. Test actual trigger execution under FORCE RLS and the effective trigger-function owner.
- The Volleyball migration creates a substantial module and several SECURITY DEFINER RPCs. Validate its complete application-facing contract, not just successful SQL replay.
- The current live advisor's SECURITY DEFINER warnings are not, by themselves, evidence that all such functions should be revoked. Classify each function by intended caller and test its guards.

## Release gate

No production DDL/DML, grants, policy changes, migration-ledger edits, merge, or production deployment is authorized by this plan. PR #24 and PR #34 remain review artifacts. CI/replay success in an isolated environment is necessary but not sufficient.

Production readiness still requires: successful backup/restore drill, a reviewed forward migration, clean isolated replay/security tests, Auth leaked-password protection enabled, fresh Netlify Preview built from the reviewed head, authenticated admin/member workflows, anonymous public portal workflows, tenant-isolation tests, and browser acceptance evidence.
