# Forward-only reconciliation implementation plan

Status: design and verification plan only. This document is not executable SQL and does not authorize production changes.

Project: Supabase `megbqtoihsuouiaxpifl`
Baseline: `docs/operations/live-schema-reconciliation-findings-2026-11-26.md`
Read-only preflight: `supabase/diagnostics/20261126_live_reconciliation_preflight.sql`
Related PRs: #24 (integration), #34 (historical source recovery)

## Release boundary

The live database is not a clean predecessor for the four absent historical migrations. Do not replay those files directly, synthesize migration-ledger rows, merge integration PRs, or deploy production from this plan. All schema work starts in a disposable isolated database restored from a verified backup.

## Fresh live preflight — 2026-11-26

A SELECT-only preflight was executed against the live project. It returned no personal member values and made no database changes.

- The four historical migrations remain absent from the live ledger: `20261119120000`, `20261119150000`, `20261119180000`, `20261119200000`.
- `private.sports_member_private` is missing.
- `public.sports_member_history` exists with RLS enabled but FORCE RLS disabled.
- The history table currently has zero rows.
- Table ACL checks report anon and authenticated both have SELECT, INSERT, UPDATE, and DELETE privileges on `sports_member_history`. This is a high-priority least-privilege defect to remediate only in an isolated, tested forward migration.
- `private.has_active_tenant_role(uuid,text[])` is missing.
- All nine Volleyball operational relations are missing.
- Aggregate counts: 5 tenants, 4 tenant memberships, 6 sports members, 0 member-history rows.

These findings reinforce NO-GO for direct historical replay or live migration. In particular, the empty history table is not a reason to skip the audit design; first prove the intended audit capture and access paths in an isolated restored environment.

## Implementation units

### A. Preflight and inventory (read-only)
- Assert required base relations, columns, composite keys, FK targets, extensions, owners, and expected current policy names.
- Capture definitions and ACLs for tenant memberships, members, events, results, and member history.
- Stop on drift from the recorded baseline.
- Use aggregate counts only for private-field reconciliation; never print phone numbers or birth dates.

### B. Member-private sidecar
- Define the private-data contract and exact FK/cascade semantics before DDL.
- Backfill only after a conflict report compares source and destination rows; never overwrite conflicting destination rows.
- Preserve current member self-service policies and authenticated privileges for membership_number/category.
- Keep phone and birth_date unavailable to anon/authenticated table/column grants.
- Verify tenant isolation through real application paths.

### C. Tenant identity immutability
- Extend tenant immutability only after enumerating every affected write path.
- Protect membership user identity as well as tenant identity where required by the domain contract.
- Apply triggers only after checking existing triggers and trigger ordering.
- Test legitimate updates, cross-tenant reassignment denial, membership identity mutation, and last-active-owner concurrency.

### D. Member-history security and audit
- Reduce direct client ACLs explicitly; RLS policy absence alone is insufficient.
- Validate FORCE RLS and actual trigger-function owner/privileges before installing audit triggers.
- Keep history append-only for clients while allowing the audited write path to append.
- Prove member/private changes emit correct audit entries and failed audit writes fail safely.
- Preserve valid history indexes; do not duplicate or drop them without workload evidence.

### E. Volleyball operational module
- Confirm tables, columns, constraints, composite FKs, RPC signatures, and payloads against application code.
- Keep this module separate from member privacy/history changes.
- Validate match lifecycle, set scoring, officials, rosters, result review, audit immutability, and tenant ownership.
- Review each SECURITY DEFINER routine individually: fixed safe search_path, owner, auth/role checks, EXECUTE ACL, and negative tests.
- Do not blanket grant or revoke function execution.

## Required automated test matrix

| Area | Positive tests | Negative tests |
|---|---|---|
| Tenant isolation | Admin/member operations inside own tenant | Cross-tenant read/write/delete and FK substitution denied |
| Membership | Authorized role changes and self-service | user_id/tenant_id reassignment; removal of last active owner |
| Private data | Authorized server-side access and safe backfill | anon/authenticated direct access; conflicting backfill overwrite |
| Member history | Audit rows for member/private changes | Client UPDATE/DELETE/TRUNCATE; unauthorized append |
| Volleyball | Valid team, competition, roster, match, set and review flows | Inactive member, unauthorized official, foreign tenant IDs, invalid score, duplicate result, unauthorized approval |
| RPC security | Intended caller succeeds with valid payload | Unauthenticated misuse, inactive role, malformed/cross-tenant identifiers |
| Migration safety | Clean isolated replay and designed idempotency checks | Preflight mismatch aborts before mutation |

## Latest Supabase Advisor snapshot — 2026-11-26

- Health: zero lint findings.
- Security: three INFO findings for RLS-enabled tables without policies (`data_bank`, `finance_ledger`, `monetization_opportunities`); last observed grants were service-role-only, so do not add public policies merely to silence the advisor.
- Security: 10 SECURITY DEFINER functions callable by anon and 11 callable by authenticated. Review each intended public RPC and its guards individually; do not blanket-revoke.
- Security: leaked-password protection is disabled and remains a release gate.
- Performance: 36 foreign keys flagged as lacking covering indexes and 35 indexes flagged unused. Treat these as workload-review candidates only; do not add/drop indexes blindly.

## Verification sequence
1. Take a fresh backup and complete a restore drill into an isolated Supabase project. Record timestamps and compare schema plus aggregate row counts.
2. Build migration units A–E from exact application and database contracts.
3. Run each unit against a disposable restored database; inspect SQL diff and catalog state after each unit.
4. Run full historical replay plus the new forward migration chain from empty DB, and a separate reconciliation run against the restored live snapshot.
5. Run TypeScript, lint, unit/integration/security tests, production build, dependency audit, and Supabase advisors.
6. Deploy a fresh Netlify Preview from the reviewed commit.
7. Complete browser acceptance for admin, coach/staff/member, anonymous public portal, and tenant isolation.
8. Independently review SQL, ACL diffs, trigger ownership, RPC exposure, and rollback/restore plan.
9. Request explicit approval for merge, live migration, and production deployment as separate consequential steps.

## Outstanding external gates
- Backup and restore drill: not yet evidenced.
- Auth leaked-password protection: disabled; enable in Supabase Dashboard and verify.
- Fresh Netlify Preview from the reconciliation head: not yet evidenced.
- Browser E2E and public/admin/member acceptance: not yet evidenced.
- Isolated Supabase branch: not created; the branch-creation flow requires cost confirmation and organization context.
- Live schema changes and production deploy: intentionally not performed.

## Stop conditions

Stop on any unexpected object definition, ownership, ACL, policy, row-count, or data conflict. Do not weaken preflight assertions to make replay pass or silently skip failures. Keep production unchanged until all gates are evidenced and separately approved.
