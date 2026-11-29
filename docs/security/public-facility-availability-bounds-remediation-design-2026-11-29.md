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


## Target-branch consumer and function-body trace — 2026-11-29

The active hardening branch was inspected directly (not the default-branch-only code-search index).

### Confirmed application contract

- The only confirmed application RPC callsite found in the inspected public route is `app/api/public/sports-facilities/route.ts`.
- The route requires `facility_id`, `from`, and `to` together; parses both endpoints; rejects invalid timestamps, `to <= from`, and windows greater than **31 × 24 hours**; then calls the RPC with normalized ISO timestamps.
- The route returns the full RPC result as `occupied`; it does not request pagination or pass a limit/cursor.
- The route uses `createSupabaseServerClient`, not the service-role admin client.
- The RPC is also directly executable by `anon` and `authenticated` according to the migration grants. Therefore, the 31-day route guard is not an RPC-level security boundary.

### Confirmed database contract

- The effective definition is in `20261125093927_sports_facility_hours_and_blocks.sql`, replacing the earlier definition.
- It returns a two-column shape: `starts_at`, `ends_at`.
- It uses `UNION ALL` to return overlapping approved booking intervals and active facility-block intervals, ordered by start time.
- It does not apply a row limit, pagination, endpoint validation, or maximum query-window validation.
- It filters to active tenants, active and public facilities, and public-booking-enabled facilities. It does not return block reasons or booking metadata.
- The earlier `20261125093837_sports_public_facility_intake.sql` has an eight-hour maximum for **inquiry duration**, but that is a separate intake contract and is not evidence for the availability query horizon.

### Test coverage gap

- `tests/public-facility-intake-assertions.sql` verifies the public result shape indirectly through counts and checks that approved bookings and active blocks are both returned.
- Its availability calls use three-hour intervals. It has no assertions for NULL, equal, reversed, over-31-day, or very broad windows, nor for result-volume behavior.
- The current route's 31-day cap is confirmed application behavior, but it is not proof that the product owner approved 31 days as the authoritative direct-RPC contract.

### Remediation direction

1. Preserve the current RPC signature and two-column result shape for compatibility.
2. The **31-day route limit** is the only currently evidenced product-facing horizon. Before adopting it as the database limit, verify it against public calendar UI behavior and product documentation; do not silently infer owner approval from code.
3. Do not add a silent row cap: the current consumer expects the complete occupied-interval array and has no cursor protocol. First establish a defensible maximum result bound from the approved horizon and scheduling constraints, or design an explicit versioned pagination contract.
4. Add direct `anon` RPC boundary assertions for NULL/equal/reversed/31-day/over-31-day inputs and broad-range rejection, plus dense-interval behavior and unchanged ordering/columns.
5. Keep the existing tenant/public/booking-enabled filters and both interval sources intact.

**Status:** consumer and function-body trace completed for the confirmed public route. Product approval of the 31-day horizon and a safe output-bound contract remain release blockers. No application code, SQL migration, or live database object was changed.


## PostgreSQL 17 test-suite preparation — 2026-11-29

The existing migration-replay workflow already runs `tests/public-facility-intake-assertions.sql` after the full migration chain. The new boundary suite should be a separate file and a separate workflow step, placed immediately after that existing public-facility assertion step. It must not be wired into CI until the forward migration implementing the approved contract is present; otherwise the current schema is expected to fail the new negative assertions.

### Reusable fixture and execution context

- Reuse the synthetic public facility `30000000-0000-4000-8000-000000000002` created and published by `tests/public-facility-intake-assertions.sql`.
- Run direct-RPC boundary cases under `SET ROLE anon`, not only through the Next.js route.
- Keep the existing three-hour fixture assertions unchanged as regression coverage for approved bookings and active blocks.
- Run the new file after the existing fixture file, because the facility and its synthetic schedule records are created there.

### Required assertion groups

1. **Invalid endpoints:** NULL start, NULL end, equal endpoints, and reversed endpoints must each raise the single documented invalid-input SQLSTATE. The assertion must fail if the RPC returns normally, including an empty result.
2. **Approved boundary:** an interval exactly equal to the signed-off maximum must be accepted; a window one second beyond it and a broad multi-year interval must be rejected with the documented over-limit SQLSTATE.
3. **No data leakage:** repeat invalid and over-limit checks as `anon`; verify the function returns only `starts_at` and `ends_at`, and preserve the existing approved-booking/active-block and tenant/publication filters.
4. **Dense schedules:** seed multiple synthetic approved intervals and active blocks within the allowed horizon. Verify every expected interval is returned exactly once (subject to the documented overlap semantics), with no silent truncation.
5. **Ordering:** verify nondecreasing `starts_at`. The current SQL orders only by the first column, so equal-start rows have no deterministic tie order. If deterministic order is required by the chosen output contract, the forward migration and assertion should agree on a stable secondary key such as `ends_at`; do not imply pagination exists today.
6. **Compatibility:** verify the existing two output columns, unchanged function signature and anon/authenticated execute grants, plus the existing three-hour fixture behavior.

### Decisions deliberately not embedded in tests

- The 31-day route guard is the only currently evidenced application horizon, but product/operations approval is still required before treating it as the database contract.
- No row cap or pagination assertion can be finalized yet. The current caller consumes the complete array and no cursor contract exists. A silent row cap is unacceptable because it could hide occupied intervals.
- The existing indexes cover facility/start/end lookups for bookings and facility/start/end lookups for active blocks, but this is not a proof of a maximum result cardinality. The schema does not provide a fixed upper bound on the number of schedule rows inside a 31-day interval.

### CI activation gate

After the approved contract and forward migration exist:
1. Add `psql -v ON_ERROR_STOP=1 -f tests/public-facility-availability-bounds-assertions.sql` immediately after the existing public-facility assertion command in `.github/workflows/migration-replay.yml`.
2. Replay the full migration chain on PostgreSQL 17 and run both public-facility test files.
3. Preserve the workflow diagnostic artifacts and require a successful run before any production rollout is considered.

**Current state:** test cases and fixture/CI placement are specified; no executable assertion file is added yet because the maximum-window and output-bound contracts are not approved. This avoids committing a test that encodes an invented product limit or fails for a deliberately unresolved contract.


## Public product documentation and adjacent-consumer review — 2026-11-29

### Product contract evidence

The target-branch document `docs/PUBLIC_FACILITY_BOOKING_CONTRACT.md` explicitly describes the public calendar as an informational snapshot of approved-booking start/end intervals, not a guarantee of availability at submission time. It defines no supported calendar horizon, no pagination, and no maximum number of intervals. The separate inquiry contract permits a request duration up to eight hours; that is not a calendar-query horizon.

### Adjacent consumers reviewed

- `app/api/public/sports-facilities/route.ts`: the confirmed public availability RPC caller. It enforces the 31 × 24-hour route guard and returns the complete RPC result.
- `app/api/sports/facility-bookings/route.ts`: internal booking workflow; it reads/writes operational booking records and does not call the public availability RPC.
- `app/api/sports/facility-calendar/route.ts` and `app/facilities/calendar-manager.tsx`: internal manager calendar; it reads weekly hours and active blocks directly through tenant-scoped authenticated requests. It does not call the public availability RPC.
- `app/facilities/page.tsx`: internal facilities management UI. It embeds the manager calendar and booking workflows; it does not establish a public-calendar date-range policy.
- `app/public/page.tsx`: public landing page inspected; it presents announcements, directory and honors. No public facility-calendar UI or call to the availability endpoint was found there.
- Repository tree inspection showed the documented facility booking contract and the routes above as the facility/calendar-related application paths. No second availability RPC callsite was found in the reviewed target-branch paths.

### Conclusion

The 31-day maximum is confirmed as an API implementation guard, but **not** as an explicit public product requirement. The public product contract does not specify a horizon or pagination policy, and the inspected public landing page does not expose a calendar UI. Therefore this review does not authorize promoting 31 days into a database-level product guarantee.

### Next safe implementation boundary

- Keep 31 days as the current route-level behavior until the product owner records the intended public calendar horizon.
- The database RPC still needs direct-call input validation regardless of the eventual horizon; however, its maximum must come from an approved product contract.
- A result cap remains unjustified: the documented snapshot semantics and current full-array consumer do not define truncation behavior. Do not cap results or introduce a cursor without a coordinated API contract.
- The next code-independent task is to record the missing product decision as an explicit release blocker and ensure the future SQL assertion suite is parameterized from that signed-off value.

**Status:** adjacent consumers and the public product contract reviewed on the active branch. No new public UI, API caller, pagination protocol, or product-approved horizon was found. No code, SQL, CI workflow, or live resource was changed.
