# Assignment Authorization Integration Gate — 2026-11-28

**Branch:** `security/parallel-hardening-prep-20261126`  
**Scope:** Read-only integration readiness assessment  
**Production writes:** None. No live SQL, ACL, secret, merge, or deployment changes.

## 1. Decision

Do not connect the new pure authorization evaluator to the four volleyball routes yet.

The evaluator in `lib/tenancy/assignment-authorization.ts` is suitable as a deterministic policy function, but the repository/live-schema evidence currently available does not provide a trustworthy persisted assignment source for team and competition scopes. The existing match-official table is sport-specific and has a different lifecycle/role contract. Wiring route checks before reconciling those sources would either query a table that does not exist or authorize using incomplete/untrusted request data.

Fail-closed behavior is required once route integration begins; do not silently fall back to the current tenant-role-only check.

## 2. Confirmed route behavior

The reviewed routes call `resolveTenant`, which:
- obtains the user from the authenticated Supabase server session;
- selects an active membership and active tenant;
- resolves the tenant from the `x-tenant-id` header only after verifying membership;
- returns the authenticated user, tenant ID, and tenant role.

The four reviewed volleyball route files then apply broad role/capability gates and tenant filters. They do not query active assignments. Request bodies supply resource IDs, but must never supply the authorization principal.

## 3. Missing integration prerequisites

1. A reconciled, migration-ledger-backed team assignment table with composite tenant/team integrity.
2. A reconciled competition assignment table with composite tenant/competition integrity.
3. A decision on whether match authorization reads the existing `sports_volleyball_match_officials` table or a future shared match-assignment abstraction.
4. A trusted server-side query layer that reads assignment rows using the authenticated Supabase client and the resolved tenant.
5. RLS policies and grants that enforce the same policy for direct authenticated database access.
6. A consistent capability vocabulary shared by API and RLS.
7. Disposable PostgreSQL 17 replay plus negative integration tests.

The migration reconciliation snapshot previously showed no generic team/competition assignment tables or active-assignment helper in the live database. The historical volleyball migration is not recorded in the live migration ledger and must not be treated as deployed.

## 4. Required trusted query contract

When the schema is ready, add a server-only assignment repository with this contract:

- Inputs: `tenantId`, authenticated `userId`, exact `scope`, exact `scopeId`, and operation.
- The tenant and user IDs come only from `resolveTenant`; never from JSON, query parameters, or caller-controlled headers other than the already membership-validated tenant selector.
- Query only rows matching tenant, authenticated user, exact scope and exact resource ID.
- Require `status = active`, `valid_from <= now`, and (`valid_until is null OR valid_until > now`).
- Confirm active tenant membership and resource tenant ownership at the database boundary.
- Return a minimal typed assignment fact; never return private profile/contact fields.
- Query errors, missing tables, malformed rows, or ambiguous membership must deny access. No role-only fallback for coach/referee/staff.
- Owner/admin override is permitted only after active membership and resource tenant equality are independently established.

## 5. Route integration matrix

| Route | Operation | Required authorization |
|---|---|---|
| teams GET | list teams | owner/admin tenant-wide; otherwise only assigned team IDs |
| team members GET | read roster | owner/admin; otherwise active assignment to exact team with roster-read capability |
| team members POST | manage roster | owner/admin; otherwise explicit team roster-manage assignment |
| competition teams GET | read entries | owner/admin; otherwise assigned competition with entry-read capability |
| competition teams POST | manage entries | owner/admin; otherwise assigned competition with entry-manage capability |
| match rosters GET | read roster | owner/admin; otherwise active assignment to exact match with roster-read capability |
| match rosters POST | manage roster | owner/admin; otherwise explicit match/team assignment with roster-manage capability |

For list endpoints, apply assignment filtering in the database query. Do not fetch all tenant rows and filter in application memory.

## 6. Required tests before route integration

- assigned coach sees only the assigned team's roster;
- coach assigned to team A cannot read or mutate team B;
- staff assignment to competition A cannot manage competition B;
- referee assignment to match A cannot access match B;
- revoked, ended, future, and expired assignments deny immediately;
- missing assignment schema/query failure returns deny/503, never legacy fallback;
- owner/admin remains tenant-bound;
- user-supplied user IDs and tenant IDs cannot impersonate another principal;
- API checks and direct authenticated RLS checks produce equivalent decisions;
- bulk roster mutation is atomic and all rows satisfy match/team/member constraints.

## 7. Current status

- Pure policy evaluator and 11 focused unit tests are committed.
- The test file is included in `test:security`.
- Tests have not been executed in this environment.
- No API route has been changed to call the evaluator.
- No database migration or live database change has been made.
- PR #37 remains a draft and unmerged.

## 8. Next safe implementation step

Reconcile the assignment schema against the full migration history and current catalog, then create additive team/competition assignment migrations and a match-official adapter proposal. Only after disposable PostgreSQL 17 replay and negative RLS/API tests should the routes be integrated. Production application requires separate explicit approval.
