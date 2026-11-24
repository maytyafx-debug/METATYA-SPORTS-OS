# Sports OS — Security and Branch Integration Execution Record

**Audit date:** 2026-11-24  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Working branch:** `chore/security-and-integration-gates-v1`  
**Base:** `feat/athlete-portal-auth-v1` at `55e86be05863221dc2ede4d22d3cfef5047f2d3a`  
**Supabase project inspected read-only:** `megbqtoihsuouiaxpifl`

## Stage 1 — security and migration safety

### Live evidence rechecked

The live migration ledger still contains 21 versions. The master inventory on PR #19 records 36 repository migration files, 16 matched versions, 20 pending repository files and five live versions without matching local source files. This is not a safe bulk-migration queue.

Read-only PostgreSQL ACL inspection confirmed:

| Table | authenticated table ACL | RLS | Policy observed |
|---|---|---|---|
| `sports_coach_profiles` | SELECT, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | active-tenant owner/admin manage |
| `sports_referee_profiles` | SELECT, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | active-tenant owner/admin manage |
| `sports_specialist_profile_history` | SELECT, INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | admin SELECT and INSERT |
| `sports_member_history` | anon and authenticated have broad table privileges | enabled; FORCE off | authenticated admin SELECT and INSERT |

RLS does not govern PostgreSQL TRUNCATE. The targeted proposal in `supabase/proposals/security_privilege_hardening_v1.sql` revokes authenticated TRUNCATE from the three confirmed tables and removes authenticated DELETE from the append-only specialist history table. It does not alter data, policies, table ownership, service-role grants, or live Supabase.

The companion assertion file verifies RLS remains enabled, the dangerous grants are absent, and expected SELECT/INSERT/UPDATE grants remain. The proposal and assertions are intentionally outside `supabase/migrations`; they must pass isolated replay and code review before any production migration is generated or considered.

### Deliberately unresolved security item

The broad `sports_member_history` ACL is not changed by this proposal. The existing repository hardening migration depends on private-schema helpers and a private member-data table whose live presence/provenance is not established. The current replay assertion also expects a different final access contract (trigger-mediated writes, no authenticated direct INSERT, read-only history). Do not replace that design with a quick grant patch. Recover source history and reconcile the full dependency chain first.

### Other security release blockers

- Five historical specialist migration sources remain unrecovered.
- Twenty pending migrations still require per-file schema, policy, grant, trigger, data-effect and dependency reconciliation.
- Core member/event/result hard-delete grants and policies need application compatibility review before revocation.
- Leaked-password protection is disabled in Supabase Auth.
- Three non-sports tables (`data_bank`, `finance_ledger`, `monetization_opportunities`) have RLS enabled without policies; keep them default-deny and review separately from this narrow change.

## Stage 2 — branch and PR integration

### Current branch graph and verified CI

| PR | Head → base | Current evidence | Integration status |
|---|---|---|---|
| #19 | master inventory → athlete portal auth | Draft, open, mergeable; no check runs on current head | Documentation/audit reference |
| #18 | athlete portal auth → athlete services | Draft; quality and migration replay passed on recorded head | Depends on #17 |
| #17 | athlete services → complete product | Draft; CI status must be rechecked at current head before merge | Parent of #18 |
| #16 | Ilam dashboard foundation → main | Quality and migration replay passed on recorded head | Independent main-based line; reconcile before stacking |
| #15 | marketplace → main | Draft; separate multi-domain product boundary | Keep isolated until shared identity/privacy contracts are reviewed |
| #14 | RBAC/API alignment → main | Quality and migration replay passed on recorded head; GitHub reported mergeable=false at audit | Review conflict/base drift; do not merge blindly |
| #13 | Platform Owner foundation → main | Migration replay failed at the Platform Owner global-access/audit/tenant-isolation assertion; earlier replay steps passed | Blocked pending test/authorization correction |
| #12 | Platform Owner governance docs → main | Draft, independent main-based line | Use as requirements input, not an implementation dependency |
| #11 | federation operations → main | Quality and migration replay passed on recorded head; GitHub reported mergeable=false at audit | Reconcile schema and shared-core dependencies before stacking |

PR #17 and #18 form a deliberate dependency chain. PR #19 is based on the PR #18 head. The RBAC, Platform Owner, dashboard and federation branches are separate main-based lines and cannot be assumed to include the athlete portal chain. A green CI run does not prove that branches are conflict-free or safe to merge.

### Required consolidation order

1. Freeze migration execution and preserve the current live database state.
2. Complete the security source/dependency audit and isolated test of the narrow privilege proposal in this branch.
3. Resolve PR #13's failing Platform Owner integration assertion and verify the exact authorization behavior with synthetic multi-tenant tests.
4. Reconcile PR #14 against the current canonical tenancy/permission contract and resolve its branch conflict/base drift.
5. Reconcile PR #16 and PR #11 with the chosen shared-core baseline; preserve existing features and avoid duplicate migrations/routes.
6. Review PR #17, then PR #18 in dependency order; retain the existing athlete self-service security controls.
7. Keep PR #15 separate until marketplace consent, public profile, minor-safeguarding, sponsor and payment boundaries are reviewed.
8. Build one integration candidate and require green quality + migration replay + security tests + typecheck + lint + dependency audit + production build before requesting merge approval.

### Explicit no-write boundaries

This work branch does not authorize live DDL/DML, migration application, grants, policies, seeds, Auth or Storage changes, deployment, PR merge, branch deletion, or force push. No live data was used as test fixtures. All proposed database changes must first pass isolated PostgreSQL replay.

## Current result

Stage 1 has a narrow, testable security proposal ready for isolated CI validation. The member-history and migration-source problems remain explicit blockers rather than being hidden by a broad grant change.

Stage 2 has a verified branch dependency map and CI-based integration order. No branches have been merged or rebased; the conflicts and failed checks are recorded for targeted correction.


## CI follow-up — isolated source-recovery fixture

The first migration-replay attempt successfully replayed the repository migration chain but stopped before applying the privilege proposal because `sports_coach_profiles` is not reconstructed by the currently available historical migration sources. This confirms a source-history gap; it is not evidence that the live table is absent.

A test-only fixture was added at `tests/security-privilege-hardening-fixture.sql`. It creates only the minimal synthetic tables, RLS-enabled state, policy shapes and audited grants needed for this privilege test inside the ephemeral PostgreSQL CI database. It does not claim to reconstruct the missing historical migration sources and is never applied to live Supabase.

The migration-replay workflow now runs in this order:
1. Replay the repository's existing migration chain in ephemeral PostgreSQL.
2. Create the explicitly labelled synthetic ACL fixture.
3. Apply the proposal-only privilege revocations.
4. Run the new privilege assertions.
5. Continue the existing privacy, tenant-isolation, public-service and sport-module assertions.

The initial failure and fixture correction are retained as evidence. The proposal remains unverified until the new head's migration-replay job completes successfully.


## CI follow-up — fixture privilege inheritance correction

The next isolated run confirmed the proposal SQL executed successfully. The new assertion then detected that the shared CI bootstrap grants broad default table privileges to `PUBLIC`; those inherited privileges made `has_table_privilege('authenticated', ..., 'TRUNCATE')` remain true even after the direct authenticated grant was revoked.

The synthetic fixture was corrected to revoke the bootstrap's `PUBLIC`, `anon`, and `authenticated` defaults on its three synthetic tables before granting the same direct ACL shape observed in the live catalog. This keeps the test faithful to the audited live ACL and ensures the assertion detects inherited as well as direct privileges. The proposal SQL itself was not weakened.

A fresh CI run on the updated branch is required before the proposal can be considered verified.


## Verified CI result — 2026-11-24

The latest recorded head `ead1ec7db94bb3b7e2636bcf1b7109e29ab4f94d` completed both required workflows successfully:
- Migration replay/security integration run `45420138175`: all steps passed, including application of the narrow privilege proposal in ephemeral PostgreSQL and specialist privilege assertions.
- Quality run `45420138329`: TypeScript, ESLint, tenant authorization/volleyball tests, production dependency audit, and production build passed.

This verifies the proposal in isolated PostgreSQL only. It does not authorize or perform a live Supabase grant change.

## PR #13 blocker — exact failure and diagnostic follow-up

The latest available Platform Owner migration-replay log (run `44761030787`) shows the historical chain, Platform Owner draft application, privacy/member-history assertions, and volleyball assertions all passed. The failure occurs in `tests/platform-owner-db-integration.sql` at the tenant-admin own-tenant visibility assertion: expected 5 rows, but the assertion did not pass. This is a tenant authorization regression candidate, not a harmless CI formatting issue.

A diagnostic-only test commit `c845434e8d6742c3c15bd86d3f70d6537ee48fea` was pushed to the Platform Owner branch to include the actual observed row count in the next failure output. No workflow run for that diagnostic head was visible at the time of this update. Do not weaken the assertion or change authorization policy until the actual count and RLS predicate behavior are verified.

The Platform Owner branch also remains divergent from current `main` (30 commits ahead and 12 behind at the last comparison). Resolve the authorization failure and reconcile this base drift before integration; no rebase, merge, or force push has been performed.
