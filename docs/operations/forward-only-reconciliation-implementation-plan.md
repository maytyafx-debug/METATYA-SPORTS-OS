# Forward-only reconciliation implementation plan

Status: design and verification plan only. This document is not executable SQL and does not authorize production changes.

Project: Supabase `megbqtoihsuouiaxpifl`
Repository: `maytyafx-debug/METATYA-SPORTS-OS`
Baseline evidence: `docs/operations/live-schema-reconciliation-findings-2026-11-26.md`
Related PRs: #24 (integration), #34 (historical source recovery)

## Release boundary

The live database is not a clean predecessor for the four absent historical migrations. Do not replay those files directly, synthesize migration-ledger rows, merge integration PRs, or deploy production from this plan. All schema work starts in a disposable isolated database restored from a verified backup.

## Implementation units

### A. Preflight and inventory (read-only)
- Assert required base relations, columns, composite keys, FK targets, extensions, owners, and expected current policy names.
- Capture definitions and ACLs for tenant memberships, members, events, results, and member history.
- Assert the live state matches the recorded baseline; stop on drift rather than adapting silently.
- Record aggregate counts only for private-field reconciliation; never print phone numbers or birth dates.

### B. Member-private sidecar
- Define the intended private-data contract and exact FK/cascade semantics before DDL.
- Backfill only after a conflict report compares source and destination rows; never overwrite a conflicting destination row.
- Preserve current member self-service policies and authenticated privileges for membership_number/category.
- Keep phone and birth_date unavailable to anon/authenticated table/column grants.
- Verify tenant isolation and private-field access through real application paths.

### C. Tenant identity immutability
- Extend tenant immutability only after enumerating every affected write path.
- Protect membership user identity as well as tenant identity where the domain contract requires it.
- Apply triggers to each approved relation only after checking existing triggers and trigger ordering.
- Add tests for legitimate tenant-scoped updates, rejected cross-tenant reassignment, and membership identity mutation.
- Preserve the last-active-owner invariant under concurrent membership changes.

### D. Member-history security and audit
- Reduce direct client ACLs explicitly; RLS policy absence alone is not sufficient.
- Validate FORCE RLS behavior and actual owner/privileges of any trigger function before installing audit triggers.
- Keep history append-only for clients while allowing the audited write path to append.
- Prove that member/private changes produce correct audit entries and failed audit writes fail safely.
- Preserve existing valid history indexes; do not duplicate or drop them without workload evidence.

### E. Volleyball operational module
- Confirm every table, column, enum/check constraint, composite FK, RPC signature, and payload against application code.
- Build the module in a separate migration unit from member privacy/history changes.
- Validate match lifecycle, set scoring boundaries, officials, rosters, result review, audit immutability, and tenant ownership.
- Review every SECURITY DEFINER routine individually: fixed safe search_path, owner, auth.uid()/role checks, EXECUTE ACL, and negative authorization tests.
- Do not blanket grant or revoke function execution.

## Required automated test matrix

| Area | Positive tests | Negative tests |
|---|---|---|
| Tenant isolation | Admin/member reads and writes within own tenant | Cross-tenant read, insert, update, delete, and foreign-key substitution denied |
| Membership | Authorized role changes and member self-service | user_id/tenant_id reassignment; removal of last active owner |
| Private member data | Authorized server-side read/write and safe backfill | anon/authenticated direct read/write; conflicting backfill overwrite |
| Member history | Audit rows emitted for member/private changes | Client UPDATE/DELETE/TRUNCATE; unauthorized append |
| Volleyball | Valid team, competition, roster, match, set and review flows | Inactive membership, unauthorized official, foreign tenant IDs, invalid score, duplicate result, unauthorized approval |
| RPC security | Intended caller succeeds with valid payload | anon/authenticated misuse, stale/inactive tenant role, malformed or cross-tenant identifiers |
| Migration safety | Clean isolated replay and second-run/idempotency assertions where designed | Preflight mismatch aborts before any mutation |

## Verification sequence
1. Obtain a fresh backup and complete a restore drill into an isolated Supabase project. Record timestamps and compare schema plus aggregate row counts.
2. Build migration units A–E from exact application and database contracts.
3. Run each unit against a disposable restored database; inspect SQL diff and catalog state after each unit.
4. Run full historical replay plus the new forward migration chain from an empty database, and a separate reconciliation run against the restored live snapshot.
5. Run TypeScript, lint, unit/integration/security tests, production build, dependency audit, and Supabase advisors.
6. Deploy a fresh Netlify Preview from the reviewed commit.
7. Complete browser acceptance for admin, coach/staff/member, anonymous public portal, and tenant isolation.
8. Independently review SQL, ACL diffs, trigger ownership, RPC exposure, and rollback/restore plan.
9. Only then request explicit approval for merge, live migration, and production deployment as separate consequential steps.

## Outstanding external gates
- Backup and restore drill: not yet evidenced.
- Auth leaked-password protection: disabled in last observed Advisor snapshot; enable in Supabase Dashboard and verify.
- Fresh Netlify Preview from the reconciliation head: not yet evidenced.
- Browser E2E and public/admin/member acceptance: not yet evidenced.
- Live schema changes and production deploy: intentionally not performed.

## Stop conditions
Stop the migration unit on any unexpected object definition, ownership, ACL, policy, row-count, or data conflict. Do not weaken preflight assertions to make replay pass. Do not silently skip failures. Keep production unchanged until all gates are evidenced and separately approved.
