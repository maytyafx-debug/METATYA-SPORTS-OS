# Sports OS — Operational Schema Migration Sequence

**Snapshot:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**Status:** Architecture proposal / source and live-catalog review only  
**Production writes:** None. No migration was executed, no live object was changed.

## 1. Decision

Do not apply `20261119180000_010_volleyball_operational_module.sql` unchanged, and do not create the proposed generic assignment tables yet.

The migration is a sport-specific operational schema, while the assignment contract is intended to be shared by multiple sports. Its current team and competition identifiers reference `sports_volleyball_teams` and `sports_volleyball_competitions`; a generic assignment table that references those tables would silently make the supposedly shared authorization layer volleyball-specific.

The correct sequence is to establish a stable shared operational resource identity first, then attach sport-specific details and assignment records to those shared identities. If the product explicitly chooses a sport-local pilot instead, that narrower design must be named as such and must not be presented as the reusable Sports OS core.

## 2. Evidence rechecked

### Live catalog (read-only)

- The live migration ledger has 49 rows and ends at `20261128051545`.
- Live `public.sports_*` tables include `sports_tenants`, `sports_tenant_memberships`, `sports_members`, `sports_events`, and `sports_results`.
- No `sports_volleyball_*`, `sports_team_assignments`, or `sports_competition_assignments` table exists in the live public catalog.
- The live membership role check already includes `owner, admin, referee, coach, staff, member`; the historical initial migration's narrower role list is therefore not an accurate current-schema baseline.

### Historical volleyball migration source

The unledgered file `20261119180000_010_volleyball_operational_module.sql` defines nine volleyball-specific tables and depends on `private.has_active_tenant_role`.

Important source-level observations:

1. Team and competition entities are sport-specific (`sports_volleyball_teams`, `sports_volleyball_competitions`), not shared resource identities.
2. `sports_volleyball_match_officials` has `user_id`, `official_role`, `status` (`assigned/accepted/declined/replaced`), `assigned_by`, and `created_at`; it has no `valid_from`, `valid_until`, `ended_at`, or generic assignment-role vocabulary.
3. The official validation trigger checks active tenant membership and permits a tenant role of `referee`, or `staff` only when `official_role='scorer'`.
4. Match roster validation checks that the selected team is one of the match's two teams and that the member is an active member of that team.
5. Competition-match validation checks that both teams are registered in the competition.
6. Existing RLS policies grant broad tenant-role access (including broad coach/staff reads and writes on several operational tables). These policies do not implement the newer assignment-scoped authorization contract.
7. Result submission and result decision are transactional SECURITY DEFINER RPCs; direct client writes to match set rows and match result state are restricted.
8. The migration contains no generic team-staff or competition-assignment table.

These are source facts only. The migration is not in the live ledger and none of these volleyball relations exist in the live catalog snapshot.

## 3. Target shared data model

Before assignments, introduce stable shared operational identities:

### 3.1 Shared teams

Proposed `sports_teams`:
- `id`, `tenant_id`, `name`, `sport_code`, `season_id` (optional), `status`, creator and timestamps.
- Unique key `(id, tenant_id)`.
- Tenant-scoped constraints and indexes.
- The shared table owns team identity and lifecycle, not sport-specific tactics or rules.

### 3.2 Shared team membership

Proposed `sports_team_members`:
- `id`, `tenant_id`, `team_id`, `member_id`, `status`, `joined_at`, `ended_at`.
- Composite foreign keys to the team and member using `(id, tenant_id)`.
- A defined history strategy: preserve ended memberships; enforce only one current active membership for the same team/member.
- Sport-specific roster details belong in extension tables or validated JSON-free typed columns in a sport module, not in the authorization principal model.

### 3.3 Shared competitions and entries

Proposed `sports_competitions` and `sports_competition_teams`:
- Stable competition identity and lifecycle shared across sports.
- Entries connect teams and competitions within the same tenant using composite foreign keys.
- Sport-specific format/scoring rules stay in extension tables or module-owned tables.

### 3.4 Shared matches

Proposed `sports_matches`:
- Stable match identity, tenant, competition/event linkage, participating shared team IDs, schedule, and status.
- Enforce tenant-consistent references and participant membership at the database boundary.
- Sport-specific scoring and match detail tables reference `(match_id, tenant_id)`.

### 3.5 Assignment tables

Only after the shared resource tables exist:

- `sports_team_assignments` → composite FK to `sports_teams(id, tenant_id)`.
- `sports_competition_assignments` → composite FK to `sports_competitions(id, tenant_id)`.
- Future `sports_match_assignments` → composite FK to `sports_matches(id, tenant_id)`, only after match-official lifecycle is unified.

Assignment rows identify the authenticated principal with `user_id`; `member_id` is optional profile linkage only. Preserve multi-person/multi-role assignments, effective dates, actor metadata, and ended/revoked history. Prevent duplicate current active assignments using partial unique indexes. Assignment reads and writes must be RLS-protected and tenant-bound.

## 4. Match-official adapter — compatibility rules

Do not pretend the current volleyball official table already satisfies the generic assignment contract.

A temporary adapter, if the volleyball module is retained, must explicitly map:

| Existing official value | Adapter treatment |
|---|---|
| `user_id` | principal `userId` |
| `tenant_id` | tenant identity |
| `match_id` | exact match scope ID |
| `first_referee`, `second_referee` | referee capability, distinct duty retained |
| `line_judge` | officiating duty; capability must be explicitly decided |
| `scorer` | scorer capability, not interchangeable with referee |
| `assigned`, `accepted` | potentially current; acceptance requirement must be decided before allowing match actions |
| `declined`, `replaced` | deny operational access |
| `created_at` | assignment creation time only; not a validity start contract |
| no end/validity fields | no fabricated end dates; adapter must use status and a documented lifecycle rule |

The current pure evaluator's `ScopedAssignment` expects `status='active'`, `validFrom`, and one normalized role such as `referee` or `scorer`. It cannot consume the existing official row without a deliberate adapter and explicit policy decisions. Do not coerce `assigned` or `accepted` to `active` until the product rule is settled.

## 5. Forward-only migration sequence

| Order | Migration unit | Scope | Gate before proceeding |
|---:|---|---|---|
| 0 | Shared helper reconciliation | Review and define the active-tenant helper independently of unledgered 19120000; preserve live role constraints and existing policies | Catalog diff, ownership/search_path/grants review, negative membership tests |
| 1 | Shared operational resources | Create `sports_teams`, `sports_team_members`, `sports_competitions`, `sports_competition_teams`, `sports_matches` with composite tenant keys | Disposable PG17 replay, FK/tenant mismatch tests, no role-only broad policy |
| 2 | Sport module compatibility | Rework volleyball-specific details to reference shared IDs, or retain as a separately named sport-local pilot with an explicit non-core status | Full dependency and API inventory; no historical migration applied unchanged |
| 3 | Team/competition assignments | Create shared assignment tables, lifecycle constraints, append-preserving history, indexes and narrow RLS | Two-tenant SQL integration tests and direct RLS/API policy parity |
| 4 | Match official adapter | Map existing official duty/status model to the normalized policy without losing duty detail | Tests for every official role/status and role eligibility |
| 5 | API integration | Add trusted server-side assignment repository and replace role-only route gates; fail closed on schema/query errors | API negative tests, list query scoping, atomic bulk-write tests |
| 6 | Release preparation | Disposable PostgreSQL 17 full replay, catalog diff, migration checksums, rollback/forward recovery plan | Separate explicit approval before production changes |

Do not insert historical ledger rows manually. Do not edit the old unledgered historical migration and then pretend it was the applied production source. New work must use uniquely timestamped forward migrations with explicit dependencies.

## 6. Authorization and RLS invariants

- Principal identity comes from `auth.uid()` and authenticated server session only.
- Tenant and resource IDs must be validated together; a matching UUID in another tenant never authorizes access.
- Owner/admin override is limited to the active tenant and must not bypass resource integrity or sensitive-data restrictions.
- Coach, referee, and staff are never granted tenant-wide operational access solely by their broad tenant role.
- Listing routes must filter to authorized resource IDs in the database query; no tenant-wide fetch followed by in-memory filtering.
- A missing assignment table/helper, malformed row, or failed query denies access; there is no legacy role-only fallback.
- RLS and API must produce the same allow/deny result.
- Audit records identify actor, principal, resource, role/duty, status transition, validity, and reason; never include private contact details.

## 7. Required test matrix

### Shared resource integrity
- team, member, competition, match, and entry tenant mismatch rejected;
- team cannot be registered twice concurrently in the same competition;
- match participants must be registered entries when competition is set;
- roster member must be active on the exact team;
- invalid bulk roster request is atomic.

### Assignment lifecycle
- multiple coaches and multiple roles can coexist on one team;
- same user can hold different roles on different teams;
- duplicate active assignment for same tenant/resource/user/role rejected;
- future, expired, ended, revoked, or membership-suspended assignment denied;
- assignment in tenant A cannot authorize tenant B;
- role can perform only its declared operation.

### Official adapter
- referee duties do not inherit scorer-only capabilities and vice versa;
- declined/replaced officials denied;
- assigned vs accepted behavior follows the explicitly selected policy;
- staff cannot become an official for a referee-only duty;
- official assigned to match A cannot access match B.

### RLS/API parity
- test direct authenticated SQL and each API route for both allowed and denied cases;
- ensure owner/admin remains tenant-bound;
- ensure user-supplied principal IDs cannot impersonate another user;
- query failure or missing schema returns deny/503, never a role-only fallback.

## 8. Current implementation boundary

- No migration file was created in this step; this is an architecture and sequencing gate, not executable SQL.
- No live SQL write, DDL, DML, ACL change, secret change, migration-ledger edit, merge, or deployment occurred.
- Unit tests, SQL integration tests, disposable PostgreSQL 17 replay, TypeScript, lint, build, and browser runtime were not run in this step.
- PR #37 remains open and Draft until independently read back.
