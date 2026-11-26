# Live schema reconciliation findings — 2026-11-26

## Scope and safety

This is a read-only reconciliation record for Supabase project `megbqtoihsuouiaxpifl` (tenant `ilam-sports-board`). It compares the live PostgreSQL catalog and migration ledger with the four repository migration sources on `integration/sports-os-unified-v1`.

No DDL, DML, grant, policy, migration-ledger write, backup, restore, merge, or deployment was performed while collecting these findings. The four historical migrations must **not** be replayed blindly against the live project.

Repository sources:
- `20261119120000_sports_tenant_security_alignment.sql` (blob `74a71a2575fb488629711bcce2457b1e0191cb16`)
- `20261119150000_sports_member_history_hardening.sql` (blob `7ec79ec9eaaf65e1a67edbe4c058051a88932c69`)
- `20261119180000_010_volleyball_operational_module.sql` (blob `0c7cadf596ffa71e1ad035530c13845aa6bb9966`)
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` (blob `44a87d62b8dc28d25a2b18aabee88e692e2873a5`)

## Observed live state

### Migration ledger
The live ledger contains 48 migrations. None of the four versions above is present:
- `20261119120000`
- `20261119150000`
- `20261119180000`
- `20261119200000`

### Tenant authorization / member privacy (19120000)

| Object or property | Live observation | Consequence |
|---|---|---|
| `private.has_active_tenant_role(uuid,text[])` | Absent | Cannot apply policies/RPCs that depend on this helper until a reviewed implementation is installed |
| `public.sports_member_private` | Absent | Private contact/birth-date sidecar table is not installed |
| Tenant-immutability triggers | Only `sports_members_tenant_immutable` is present; no corresponding trigger was found on `sports_events`, `sports_results`, or `sports_tenant_memberships` | Partial overlap with the historical migration; required coverage and membership identity protection are missing |
| `sports_prevent_tenant_change()` | Exists, owned by `postgres`, SECURITY INVOKER, fixed `search_path=pg_catalog`; body checks only `tenant_id` immutability | It does **not** implement the historical migration's membership `user_id` immutability branch; review before replacement |
| Membership role CHECK | Already exactly allows owner/admin/referee/coach/staff/member | No constraint rewrite is needed |
| `sports_members` phone/birth_date column grants | No grants to anon/authenticated found | Current column-level ACL does not expose these two columns to those client roles |
| `sports_members` membership_number/category | Column privileges exist for authenticated | Preserve these later self-service/catalogue contracts |
| Existing member/event/result policies | Differ from the historical migration; member self-service policies exist elsewhere in the current chain | Replacing policies wholesale with the 19120000 historical set could regress current member self-service behavior |

**Important conflict:** 19120000 grants authenticated DELETE on `sports_members`; 19200000 later revokes it and drops the delete policy. Therefore 19120000 is not a safe standalone replay and the final-state ACL must be composed across the full dependency chain.

### Member history (19150000 and 19200000)

| Object or property | Live observation | Consequence |
|---|---|---|
| `sports_member_history` | Exists; RLS enabled, FORCE RLS disabled | FORCE RLS remains outstanding |
| SELECT/INSERT policies | Existing `sports_member_history_select_admin` and `sports_member_history_insert_admin` policies | Current policy predicates use active owner/admin membership directly; compare semantics before replacing with helper-based policy |
| Indexes | `sports_member_history_changed_by_idx`, `sports_member_history_member_tenant_idx`, and existing PK/tenant-member-created index are present | Do not recreate or drop these indexes |
| Table ACL | anon and authenticated currently have broad table privileges, including INSERT/UPDATE/DELETE/SELECT | Must reconcile explicitly; RLS policy absence for UPDATE/DELETE is not a substitute for least-privilege ACL |
| `sports_members_audit_history` trigger | Absent | Member change history capture is not installed |
| `sports_member_private_audit_history` trigger | Absent; private table itself is absent | Private-field history cannot operate yet |
| `sports_member_history_immutable` trigger | Absent | Append-only protection is not installed |
| Private audit/history functions | Absent | 19200000 behavior is not installed |

The live state is a **partial overlap** with 19150000: its expected indexes and policies exist, but FORCE RLS is off and its historical migration version is absent. The 19200000 final hardening is not reflected in current grants/triggers. A forward migration must preserve the existing valid indexes, retain tenant scoping, and remove unnecessary client ACLs only after testing the intended service-role and SECURITY DEFINER write path.

### Volleyball module (19180000)

All nine tables are absent:
- `sports_volleyball_teams`
- `sports_volleyball_team_members`
- `sports_volleyball_competitions`
- `sports_volleyball_competition_teams`
- `sports_volleyball_matches`
- `sports_volleyball_match_officials`
- `sports_volleyball_match_sets`
- `sports_volleyball_match_rosters`
- `sports_volleyball_result_audit`

No `sports_volleyball_*` functions or triggers were found. This migration is not partially installed in the live schema snapshot. Its RPCs, role checks, match scoring rules, result approval, audit immutability, tenant foreign keys, and grants require isolated replay plus positive and negative authorization/contract tests before any live application.

## Safe forward-reconciliation requirements

1. Keep the historical four versions absent from the live ledger until the approved reconciliation is complete; do not insert ledger rows manually.
2. Build a **new forward-only migration** from the observed final-state contract, not by blindly replaying historical files.
3. Before any DDL, the migration must fail closed if required base tables/columns, composite keys, FK targets, expected existing policy names, or ownership assumptions differ.
4. Preserve current member self-service behavior and the existing `membership_number` / `category` column grants. Do not reintroduce authenticated DELETE on `sports_members`.
5. Preserve the current no-client-grant posture for `phone` and `birth_date`; private sidecar backfill must compare existing values and report conflicts without overwriting them.
6. Reconcile member-history ACLs to the intended minimal final state, explicitly verify anon/authenticated/service_role behavior, then test SECURITY DEFINER triggers under FORCE RLS and the actual function owner.
7. Add FORCE RLS and append-only history controls only with tests proving that authorized audit triggers can append while clients cannot mutate history directly.
8. Install the volleyball module only after verifying all table names, columns, composite FKs, RLS policies, function execute grants, and RPC payload contracts against the application. Include cross-tenant denial tests and score-boundary tests.
9. Run full isolated migration replay, security tests, fresh staging Preview, browser E2E, and tenant-isolation acceptance before requesting production approval.
10. Take a restorable backup and complete a restore drill before any production schema change.

## Release decision

**NO-GO for live migration, merge, and production deployment.** The schema is not a clean predecessor state for these historical migrations: it contains partial tenant/member-history objects, divergent later member self-service policies, broad member-history table ACLs, and no volleyball module. This record is a reconciliation artifact only, not an executable migration and not approval to change production.

Next implementation unit: write and test a new idempotent, forward-only migration proposal in an isolated branch after the application contract and function ownership have been reviewed.