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
| `sports_specialist_profile_history` | SELECT, INSERT, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN (no DELETE) | enabled; FORCE off | admin SELECT and INSERT |
| `sports_member_history` | anon and authenticated have broad table privileges | enabled; FORCE off | authenticated admin SELECT and INSERT |

RLS does not govern PostgreSQL TRUNCATE. The targeted proposal in `supabase/proposals/security_privilege_hardening_v1.sql` revokes authenticated TRUNCATE from the three confirmed tables only. A fresh read-only ACL query confirms authenticated already has no DELETE privilege on `sports_specialist_profile_history`; the proposal and synthetic fixture therefore do not manufacture or revoke that absent grant. It does not alter data, policies, table ownership, service-role grants, or live Supabase.

The companion assertion file verifies RLS remains enabled, the three TRUNCATE grants are absent after the isolated proposal, specialist-history DELETE remains absent as in the live baseline, and expected SELECT/INSERT/UPDATE grants remain. The proposal and assertions are intentionally outside `supabase/migrations`; they must pass isolated replay and code review before any production migration is generated or considered.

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


## Integrated execution update — 2026-11-24 17:15 UTC

### PR #20 final CI verification
The latest PR #20 head `cbcd9ea5ced35d7f56f5597100358db63ff0e87c` completed both workflows successfully:
- Migration replay/security integration run `45445382953`: SUCCESS. Replay, synthetic ACL fixture, isolated privilege hardening, specialist privilege checks, privacy/tenant/member-history checks, public facility/inquiry/RPC checks, and volleyball checks all passed.
- Quality run `45445383186`: SUCCESS. TypeScript, ESLint, tenant authorization/volleyball tests, production dependency audit, and production build all passed.

### Platform Owner PR #13 diagnostic correction
The diagnostic replay for head `c845434e8d6742c3c15bd86d3f70d6537ee48fea` established that the admin's own-tenant count was 2, not the stale hard-coded 5. The fixture count can vary with the historical replay chain, so the test was changed to compare the authenticated tenant-admin count against a superuser-captured baseline for the same tenant, while retaining the explicit cross-tenant count == 0 and cross-tenant update == 0 assertions. The new test commit is `9cedd5885a6ec16944b7c0f0ea91b3398ab82021`.

CI for that new PR #13 head is currently running: migration replay run `45446253354` and quality run `45446252731`. Do not call PR #13 green until both complete successfully. The test was not weakened; it now checks complete own-tenant visibility against the fixture baseline.

### Current branch integration matrix
- PR #13 Platform Owner: Draft, mergeable at GitHub metadata level; new CI running. Must pass both workflows and receive security review before integration.
- PR #14 role/RLS alignment: Draft; CI green on head `e622d846b28c7fd3646b06104a64eed069ebfa81`; branch diverged from main (9 commits ahead, 4 behind). Requires base-drift reconciliation and review of changed API permission contracts before integration.
- PR #16 Ilam dashboard foundation: Draft; CI and migration replay green on head `5a0cce0740e579c3bf582b954449f208123bc968`; branch is 18 commits ahead and 0 behind main. Candidate for independent review after security dependency order is established.
- PR #11 federation/volleyball workspace: Draft; GitHub reports not mergeable; branch diverged from main (51 ahead, 12 behind); no PR-triggered CI result found for current head `0f6f5267c971e2d9e5027d401c06355b1fd821e2`. Blocked pending conflict and test setup review.
- PR #17 athlete services: Draft, based on `feat/sports-os-complete-product-v1`; migration replay green on head `f0c32a49e00fe5403ccb147e67d1d9462ad34269`; no matching PR-triggered quality run found in the current run lookup. Needs branch ancestry and full CI verification.
- PR #18 athlete portal: Draft, based on PR #17 branch; CI and migration replay green on head `55e86be05863221dc2ede4d22d3cfef5047f2d3a`.
- PR #20 integration gates: Draft, based on PR #18 branch; both required workflows green as above.

### Integration decision
No PR is merged by this work. PR #13 is awaiting its new CI result; PR #14 and #11 require drift/conflict reconciliation; PR #17 requires full quality verification; PR #16 is clean relative to main but still requires dependency/security review. The dependency chain #17 → #18 → #20 remains unmerged and must be reviewed as a unit after PR #13/#14 security foundations are resolved. No Supabase live mutation, deploy, rebase, force-push, or branch deletion was performed.


## Final verification checkpoint — 2026-11-24

- PR #13 head `9cedd5885a6ec16944b7c0f0ea91b3398ab82021`: CI run `45446252731` SUCCESS; isolated migration/security replay `45446253354` SUCCESS. The Platform Owner own-tenant assertion now compares against a superuser-captured fixture baseline; cross-tenant read/update assertions remain active.
- PR #20 latest head `a364cc6e6c52c7984a5d36c7487cc29dc748c567`: CI `45446382555` SUCCESS; migration/security replay `45446382651` SUCCESS.
- PR #14: both CI and migration replay SUCCESS on current head, but branch remains diverged from main (9 ahead / 4 behind).
- PR #16: both CI and migration replay SUCCESS on current head; branch is 18 ahead / 0 behind main.
- PR #11: no workflow run found for current head and GitHub reports non-mergeable; branch is 51 ahead / 12 behind main. It is not eligible for integration yet.
- PR #17: migration replay SUCCESS, but no CI quality workflow run found for current head. It remains unverified for full integration.
- PR #18: CI and migration replay SUCCESS.

## Release-readiness blockers still open

1. Five migration source versions recorded in the live ledger remain unrecovered; do not synthesize historical SQL.
2. Twenty repository migrations remain absent from the live ledger; do not bulk-apply them. Each needs exact object/definition/privilege review and an approved release sequence.
3. Live database ACL/RLS findings remain unchanged because no production mutation has been approved: authenticated TRUNCATE on three specialist tables; excessive grants on member-history; RLS/FORCE RLS and legacy DELETE grant/policy review remain open.
4. PR #14 requires controlled base-drift reconciliation (9 ahead/4 behind) before integration.
5. PR #11 requires conflict resolution and a complete green CI matrix (51 ahead/12 behind; no current CI run).
6. PR #17 needs a full quality workflow run before #18/#20 dependent chain is integrated.
7. The current staging deployment path and canonical repository alignment must be verified before deployment. A passing build does not establish a successful deployed app or live user journey.
8. Athlete account linking, real athlete sign-in, guardian consent, and complete member self-service flows still need authorized test accounts and end-to-end verification.

## Operational acceptance gate

The product is not declared production-ready until: (a) migration source gaps are resolved or explicitly retired through reviewed forward reconciliation; (b) production ACL/RLS changes are separately approved, backed up, applied and read-back verified; (c) all dependency PRs are conflict-free and green; (d) public and internal portals pass end-to-end tests with authorized test identities; (e) payment, messaging, storage and backup/recovery integrations are verified; (f) staging acceptance is approved; and (g) production deployment is separately approved and health-checked.

No live Supabase mutation, PR merge, staging/production deploy, force-push, or branch deletion was performed in this checkpoint.


## CI coverage root-cause and corrective PR — 2026-11-24

The missing quality CI on PR #17 was traced to workflow configuration, not to a test failure: PR #17 targets `feat/sports-os-complete-product-v1`, but the `pull_request.branches` filter in that base branch's `.github/workflows/ci.yml` did not include the target branch. The migration replay workflow did include it, explaining why migration replay ran while quality CI did not.

A minimal workflow-only correction was prepared in Draft PR #21:
- Branch: `fix/ci-pull-request-targets-sports-os-v1`
- Head: `b7f7c9bdf9efd52351355e2fb86bcba329cfd72f`
- PR: `https://github.com/maytyafx-debug/METATYA-SPORTS-OS/pull/21`
- Change: add `feat/sports-os-complete-product-v1` to the CI pull-request target list.
- No product code, database, permissions, or deployment changed.

PR #21 is mergeable according to GitHub, but remains Draft and unmerged. Once it is approved and merged, PR #17 must receive a new synchronization event (or equivalent controlled re-trigger) so the missing quality CI runs. No workflow dispatch action was available through the connected GitHub operations in this session.

## Historical migration source recovery checkpoint

An exact-path GitHub commit-history lookup for each of the five missing migration filenames returned no commits in this repository. The prior inventory also records that repository code/PR searches did not recover their original SQL. These five historical source files therefore remain unrecovered from available GitHub evidence. Do not create substitute files under those historical version identifiers. The only safe next path is recovery from an external backup/artifact or a separately reviewed forward-reconciliation migration based on a fresh, read-only schema/privilege snapshot.


## Live Supabase and Netlify recheck — 2026-11-24 17:21 UTC+3

Read-only recheck on the correct Supabase project `megbqtoihsuouiaxpifl` confirmed the live migration ledger still contains 21 versions, including the same five unmatched historical versions; the four previously approved athlete self-service migrations remain present. No database mutation was performed.

Current privilege catalog recheck confirms:
- `authenticated` still has `TRUNCATE` on `sports_coach_profiles`, `sports_referee_profiles`, and `sports_specialist_profile_history`.
- `authenticated` has no `DELETE` privilege on `sports_specialist_profile_history`; the earlier proposal's DELETE revoke was redundant and has been removed.
- Both `anon` and `authenticated` still have broad table privileges on `sports_member_history`, including `DELETE`; RLS is enabled but FORCE RLS is false.
- `authenticated` retains `DELETE` table privilege on `sports_members`, `sports_events`, and `sports_results`; policy and application dependency review is still required before revocation.
- Security Advisor reports three RLS-enabled tables without policies (`data_bank`, `finance_ledger`, `monetization_opportunities`) and leaked-password protection disabled. The no-policy tables are currently default-deny at the row-policy layer; do not add broad policies just to silence the advisor.
- Performance Advisor reports eight foreign keys without covering indexes and five unused indexes. These are review candidates, not automatic index additions/removals.

Netlify staging project `mtx-sportsos-staging` is reachable and its latest listed Deploy Preview is READY, but it is built from PR #16 commit `5a0cce0740e579c3bf582b954449f208123bc968` on `feat/ilam-sports-dashboard-foundation-v1`. It does not contain the later PR #17/#18/#20 integration chain. The current production-context deploy on this separate staging site is also on the same PR #16 commit. Therefore staging is not yet an acceptance build of the complete release candidate. No deploy was initiated.

A documentation-only checkpoint commit was added to PR #11 to request fresh CI evaluation, but no GitHub Actions run or combined status appeared for that new head at the time of recheck. Netlify preview statuses are not substitutes for CI or migration replay. PR #11 remains non-mergeable and 52 ahead / 12 behind main.


## Consolidated execution checkpoint — 2026-11-24 21:49 UTC+3

This checkpoint supersedes earlier status statements in this document where branch or PR state has since changed.

### CI trigger correction and dependent athlete chain
- PR #21 was merged by squash at 2026-11-24T18:16:58Z. Merge commit: `f60e5c837d3e74f95d94ec567e4a486249bcc7a1`. Its change adds `feat/sports-os-complete-product-v1` to the quality workflow's pull-request target filter.
- PR #17 remains open and Draft at head `f0c32a49e00fe5403ccb147e67d1d9462ad34269`. It is 3 commits ahead and 1 behind its base branch, mergeable=true. Its only PR-triggered run found is migration replay `45409105130` (SUCCESS); no quality CI run exists for this head. A synchronization event is still required to validate quality CI after the #21 fix.
- PR #18 remains open and Draft at head `55e86be05863221dc2ede4d22d3cfef5047f2d3a`, 20 commits ahead of PR #17's branch. Quality CI `45411280999` and migration replay `45411281038` both passed on that head.
- PR #20 remains open and Draft, based on PR #18. Its branch is 18 commits ahead and 0 behind the PR #18 base. The latest proposal/doc/test edits are on head `f3c5ae2e5a6925afd0d2bac6fe4cc13f40b3d45d`; no PR-triggered workflow run or combined status was visible for this exact head at this checkpoint. Earlier successful runs on an earlier head do not verify these latest edits.

### Other integration lines
- PR #13: quality `45446252731` and migration replay `45446253354` passed on its recorded head.
- PR #14: quality `44821119451` and migration replay `44821119425` passed on its recorded head, but its branch remains 9 commits ahead and 4 behind `main`; compare reports divergence.
- PR #16: quality `45404394356` and migration replay `45404394267` passed on its recorded head; branch is 18 ahead and 0 behind `main`. Its staging preview is not the complete athlete/security candidate.
- PR #11: branch is 52 ahead and 12 behind `main`, compare reports divergence, GitHub reports mergeable=false, and no workflow run was found for its current head. Successful Netlify previews are not CI evidence.
- PR #15 remains a separate Draft marketplace workstream and is not part of the immediate release chain.
- PR #19 remains a Draft inventory document based on PR #18; it is reference material, not a production gate.

### Fresh read-only security evidence
A read-only ACL query on the live project confirms:
- authenticated has TRUNCATE on `sports_coach_profiles`, `sports_referee_profiles`, and `sports_specialist_profile_history`.
- authenticated does not have DELETE on `sports_specialist_profile_history`; the proposal's former DELETE revoke was redundant and has been removed.
- anon and authenticated both have DELETE on `sports_member_history`; RLS is enabled and FORCE RLS is off. Its current policies are admin SELECT and INSERT only; the table has no user-defined trigger in the current catalog result. This requires dependency and intended audit-contract reconstruction before changing grants.
- The proposal in this branch remains a proposal-only artifact; no live grants, policies, migrations, or data were changed.

### Runtime and release boundary
Netlify staging `mtx-sportsos-staging` still publishes commit `5a0cce0740e579c3bf582b954449f208123bc968` from PR #16. The latest preview is READY, but does not include PR #17/#18/#20. No deploy was initiated.
The live migration ledger remains at 21 versions; the repository inventory records 36 migration files, 20 repo-only files, and five live versions without exact source files. No historical SQL was fabricated and no bulk migration was run.

### Next actions
1. Obtain a real synchronization event for PR #17 and verify both quality CI and migration replay on the resulting head.
2. Verify the latest PR #20 head with both workflows; do not rely on older green runs.
3. Recover the five missing migration sources from verifiable artifacts or prepare separately reviewed forward reconciliation; classify each of the 20 repo-only files before any live application.
4. Reconstruct the intended member-history audit/private-schema dependency chain and exact ACL contract before proposing any grant change.
5. Reconcile PR #14 and PR #11 branch drift/conflicts; review PR #16 against the canonical release baseline.
6. Build one candidate containing the approved dependency chain, deploy it only to staging after separate approval, and run internal/public/athlete end-to-end acceptance with authorized synthetic identities.
7. Keep PR merges, live database mutations, and production deployment behind their own explicit approvals.

No PR other than #21 was merged in this checkpoint. No live Supabase mutation, Netlify deployment, force push, rebase, or branch deletion was performed.
