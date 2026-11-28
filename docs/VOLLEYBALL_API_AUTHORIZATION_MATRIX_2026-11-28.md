# Volleyball API Authorization Matrix — 2026-11-28

**Review type:** Source-level review of PR #37 branch  
**Reviewed branch head:** `251422c80515f48a1da456e08b05db77386f04d9`  
**Status:** Findings and remediation contract only; no runtime security claim  
**Production impact:** None. No live SQL, data, secrets, merge, or deployment changes.

## 1. Executive finding

The four reviewed volleyball API route files enforce tenant selection through `resolveTenant` and then apply role/capability checks. They do **not** evaluate active team, competition, or match assignments. The proposed volleyball RLS policies in the unledgered migration likewise rely primarily on active tenant roles, not resource assignments.

This means authorization is tenant-role-scoped, not responsibility-scoped. It does not satisfy the assignment authorization contract in `TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md`.

The migration also contains database triggers that validate important data relationships (match roster team membership, active team membership, and match officials' active tenant role). Those integrity checks are useful but do not replace caller authorization.

## 2. API matrix

| Route | Method | Application gate | Tenant query/write scope | Assignment check | Finding |
|---|---|---|---|---|---|
| `/api/sports/volleyball/teams` | GET | `canReadVolleyballOperations(role)` | GET filters `tenant_id` | None | Any operational role in tenant can list all tenant teams |
| same | POST | `events:create OR members:create` | Insert sets server-resolved `tenant_id` | None | App currently limits creation to roles with those capabilities (owner/admin); proposed RLS is broader |
| `/api/sports/volleyball/teams/[teamId]/members` | GET | `canReadVolleyballOperations(role)` | Filters tenant + team ID | None | Any operational role can list every team roster in tenant |
| same | POST | `members:create OR events:create` | Insert sets server-resolved tenant and supplied team/member IDs | None | App gate is owner/admin under current capability map; proposed RLS allows owner/admin/staff/coach |
| `/api/sports/volleyball/competitions/[competitionId]/teams` | GET | `canReadVolleyballOperations(role)` | Filters tenant + competition ID | None | Any operational role can list all competition registrations in tenant |
| same | POST | Explicit owner/admin/staff/coach | Insert sets server tenant; accepts competition/team IDs | None | Role-only authorization; no competition assignment |
| `/api/sports/volleyball/matches/[matchId]/rosters` | GET | `canReadVolleyballOperations(role)` | Filters tenant + match ID | None | Any operational role can read every match roster in tenant |
| same | POST | Explicit owner/admin/staff/coach | Upsert rows with server tenant and request match/team/member IDs | None | Role-only authorization; database trigger validates relationships only if its migration is applied |

## 3. Role matrix implied by application source

Current `lib/tenancy/permissions.ts`:

| Role | Team/roster/competition read helper | Team creation capability | Team member creation capability | Competition registration / match roster POST |
|---|---:|---:|---:|---:|
| owner | Yes | Yes | Yes | Yes |
| admin | Yes | Yes | Yes | Yes |
| referee | Yes | No | No | No |
| coach | Yes | No | No | Yes (explicit route allowlist) |
| staff | Yes | No | No | Yes (explicit route allowlist) |
| member | No | No | No | No |

Important inconsistency: route-specific explicit role lists and shared capability checks do not express one canonical authorization vocabulary. For example, coach/staff may POST competition registrations and match rosters through explicit allowlists, while they have no corresponding general capability in `ROLE_CAPABILITIES`.

## 4. Proposed RLS source matrix (not live-state evidence)

The file `supabase/migrations/20261119180000_010_volleyball_operational_module.sql` defines these role-only policies:

| Table | SELECT roles | INSERT roles | UPDATE roles | DELETE roles |
|---|---|---|---|---|
| teams | owner/admin/referee/coach/staff/member | owner/admin/staff/coach | owner/admin/staff/coach | owner/admin |
| team_members | owner/admin/referee/coach/staff | owner/admin/staff/coach | owner/admin/staff/coach | owner/admin/staff |
| competitions | owner/admin/referee/coach/staff/member | owner/admin/staff | owner/admin/staff | owner/admin |
| competition_teams | owner/admin/referee/coach/staff/member | owner/admin/staff/coach | owner/admin/staff/coach | owner/admin/staff |
| matches | owner/admin/referee/coach/staff/member | owner/admin/staff/coach | no direct update grant | owner/admin |
| match_officials | owner/admin/referee/staff | owner/admin/staff | owner/admin/staff | owner/admin |
| match_sets | owner/admin/referee/coach/staff/member | no direct write grant | no direct write grant | no direct write grant |
| match_rosters | owner/admin/referee/coach/staff | owner/admin/staff/coach | owner/admin/staff/coach | owner/admin/staff |
| result_audit | owner/admin/referee | no direct write grant after explicit revoke | denied | denied |

This is a **source proposal only**. Migration reconciliation previously established that this historical migration is not in the live migration ledger and must not be executed unchanged. In addition, it depends on a helper that is absent from the live DB snapshot.

## 5. Data-integrity controls found in the migration source

The proposed migration includes triggers that:
- require an assigned match official to be an active tenant member with referee role (or staff for scorer);
- require a match roster's team to be one of the match's home/away teams;
- require the rostered member to be an active member of the selected team;
- require both teams in a competition match to be registered in that competition.

These controls protect data relationships but do not determine whether the current caller is assigned to that team, competition, or match. They also cannot be described as live protections until the migration is reconciled, replayed, approved, and applied.

## 6. Priority remediation

### P0 — Resolve caller authorization at resource scope
- Add server-side helpers for active team, competition, and match assignment checks.
- Derive principal from authenticated session (`auth.uid()`/verified user), never from request body.
- Apply the assignment predicate before every route read/write.
- Keep explicit owner/admin tenant-wide override only for documented management actions.
- Filter list endpoints by assignments for non-admin operational roles.

### P0 — Unify capability definitions
- Replace route-local role arrays with shared typed capabilities.
- Define separate capabilities for `teams:read`, `teams:create`, `team_rosters:read`, `team_rosters:manage`, `competition_entries:read`, `competition_entries:manage`, `match_rosters:read`, `match_rosters:manage`, and `match_officials:manage`.
- Ensure app capability and RLS matrices match exactly.

### P1 — Preserve integrity and make bulk operations atomic
- Keep the match/team/member relationship constraints.
- Ensure every row in a bulk roster request is validated and the entire operation rolls back if any row is invalid.
- Ensure competition registration verifies same-tenant competition/team relationship through composite FKs.
- Ensure active membership and assignment status are checked at transaction time to avoid stale authorization.

### P1 — Test parity
- Add API and SQL integration matrices with at least two tenants and owner/admin/coach/staff/referee/member users.
- Prove assigned coach can access only assigned team; unassigned coach is denied.
- Prove assigned official can access only assigned match; unassigned referee is denied.
- Prove revoked/expired/future assignments deny immediately.
- Prove owner/admin documented override works without crossing tenant boundaries.
- Test API and direct authenticated PostgREST access separately.

## 7. Runtime caveat

This review establishes what the checked-in route and migration source say. It does not establish whether any endpoint is reachable in a deployed build, whether the unledgered migration is active, or whether the current live RLS policies match this source. No runtime exploit is asserted.

## 8. Next implementation boundary

The next code change should be a small, independently testable shared authorization module and tests, followed by route integration. Do not write production SQL or modify live policies until:
1. migration history and schema are reconciled;
2. a disposable PostgreSQL 17 replay and negative integration tests pass;
3. the user explicitly approves the production change.
