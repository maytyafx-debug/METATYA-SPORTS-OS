# Public facility availability RPC remediation design — 2026-11-29

**Status:** design-only; not an executable migration. No production database, function, grant, policy, or application code was changed.

**Finding:** F-1 in `docs/security/security-definer-function-review-2026-11-29.md`.

## Evidence reviewed

- The live catalog review found that `public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz)` has no explicit NULL, ordering, maximum-window, or output-bound guard.
- `tests/public-facility-intake-assertions.sql` exercises this RPC with a three-hour interval and verifies that only approved bookings and active blocks are exposed, that suspended tenants are hidden, and that facilities with public booking disabled return no availability.
- The CI migration replay runs on PostgreSQL 17 and invokes `tests/public-facility-intake-assertions.sql`.
- A repository code-search query did not return call sites. The available GitHub code-search endpoint searches the default branch, not the active hardening branch; therefore this is **not** evidence that no callers exist. Before implementation, inspect all app/API consumers on the target branch and verify their expected date horizon and pagination behavior.

## Required contract decisions (release blockers)

Do not choose these values in a security patch without product evidence:

1. **Maximum requested window:** product/operations owner must approve the maximum supported interval. The current test fixture's three-hour query is only a test example, not a product maximum.
2. **Maximum returned rows:** decide whether the endpoint should have a strict row cap, keyset pagination, or a bounded window with a proven natural upper bound. A silent cap can omit valid busy intervals and mislead booking clients.
3. **Pagination compatibility:** if pagination is selected, define stable ordering and cursor fields, and review every caller before changing the RPC signature. Preserve the current signature unless a coordinated API version change is approved.
4. **Invalid input behavior:** use a consistent SQLSTATE/error contract for NULL, zero-length, reversed, and over-limit windows. Document the client-facing behavior before implementation.

Implementation must fail closed if the approved maximum is not supplied; no implicit 30/90-day fallback is acceptable.

## Proposed validation sequence

1. Trace the RPC definition and every caller on the target branch; record route/component names and date-range assumptions.
2. Confirm the result shape and sort order from the actual function body before designing a cursor or result cap.
3. Obtain the approved maximum window and result/pagination contract from existing product documentation or a recorded owner decision.
4. Prepare a separate forward migration that:
   - rejects NULL endpoints;
   - rejects `p_ends_at <= p_starts_at`;
   - rejects windows greater than the approved maximum;
   - applies the approved result-bound/pagination contract without silently dropping intervals;
   - preserves tenant-active, public-facility, booking-enabled, approved-booking, and active-block filters;
   - preserves the existing return type and grants unless a separately reviewed compatibility change is required.
5. Add PostgreSQL 17 negative and boundary assertions before any live rollout.
6. Replay the complete migration chain and run the existing public facility assertions plus the new bounds assertions on an isolated database.
7. Only after backup/recovery review, staged rollout approval, and successful isolated tests may a production migration be considered.

## Required PostgreSQL 17 assertions

The future test file should verify all of the following through the public RPC, including under `SET ROLE anon`:

| Case | Expected result |
|---|---|
| Valid short interval (existing three-hour fixture) | Existing approved-booking and active-block behavior is unchanged |
| NULL start | Rejected with the documented SQLSTATE |
| NULL end | Rejected with the documented SQLSTATE |
| Equal endpoints | Rejected |
| End before start | Rejected |
| Exactly approved maximum | Accepted |
| One unit beyond approved maximum | Rejected |
| Very broad interval | Rejected before scanning schedule rows |
| Unknown facility UUID | No rows; no cross-tenant disclosure |
| Suspended tenant | No rows |
| Public booking disabled | No rows |
| Public facility disabled/unpublished | No rows |
| More busy intervals than the chosen page/cap | Correct deterministic pagination or documented bounded result; no silent omission |

Tests should also verify the existing result columns and order, grants for anon/authenticated, and that no private block reason, applicant identity, or contact data is returned.

## CI workflow observation

Both `.github/workflows/ci.yml` and `.github/workflows/migration-replay.yml` declare `workflow_dispatch`. The migration replay targets PostgreSQL 17. The prior GitHub runs failed before Steps were materialized and their log retrieval returned `BlobNotFound 404`; the YAML alone does not explain that infrastructure-side pre-step failure. Do not label it a code/test failure without a run-level diagnostic.

## Safety boundary

This document is a review artifact only. It intentionally contains no executable SQL and does not authorize a live migration, ACL change, deploy, merge, or branch rewrite.
