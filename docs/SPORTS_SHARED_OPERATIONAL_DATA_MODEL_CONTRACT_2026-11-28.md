# Sports OS — Shared Operational Data Model Contract

**Snapshot:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**Status:** Detailed logical/relational contract; proposal only  
**Production writes:** None. No SQL migration was created or executed in this step.

## 1. Scope and design boundary

This contract specifies the shared relational identities required before assignment-scoped authorization can be safely integrated. It is deliberately independent of any one sport.

Shared entities own identity, tenant boundaries, lifecycle, and relationships. Sport modules own discipline-specific formats, roster attributes, scoring, and operational rules through extension relations keyed by the shared `(id, tenant_id)`.

The live catalog currently has no `sports_volleyball_*`, `sports_teams`, `sports_competitions`, or generic assignment tables. The historical volleyball migration is unledgered and must not be applied unchanged. Therefore this document is not executable SQL and does not imply those relations exist.

## 2. Relational contract

Every tenant-owned resource has:
- UUID primary key `id`;
- non-null `tenant_id`;
- unique composite key `(id, tenant_id)` for tenant-safe references;
- immutable `tenant_id` after insert;
- created/updated timestamps where mutable;
- explicit lifecycle status rather than deletion to represent normal closure.

Every relationship between tenant-owned resources uses a composite foreign key including `tenant_id`. A plain UUID foreign key is insufficient because it does not prove that both sides belong to the same tenant.

### 2.1 `sports_teams`

Purpose: shared identity and lifecycle of a team.

Logical fields:
- `id uuid`, `tenant_id uuid`;
- `name text` (trimmed, non-empty, bounded);
- `sport_code text` (normalized stable code);
- `status text`: `draft | active | suspended | archived`;
- `created_by uuid`, `created_at timestamptz`, `updated_at timestamptz`.

Constraints and indexes:
- primary key `id`; unique `(id, tenant_id)`;
- tenant FK to the existing tenant identity;
- `created_by` is an authenticated principal reference where the existing schema supports it;
- index `(tenant_id, sport_code, status, name)`;
- tenant-scoped uniqueness of a normalized team name only if product rules confirm names must be unique within a sport/tenant. Do not assume this yet.

No generic team table may contain discipline-specific lineup, scoring, or equipment fields.

### 2.2 `sports_team_members`

Purpose: historical membership of a person in a shared team.

Logical fields:
- `id uuid`, `tenant_id uuid`, `team_id uuid`, `member_id uuid`;
- `status text`: `active | ended | revoked`;
- `joined_at timestamptz`, `ended_at timestamptz null`;
- `created_by uuid`, `ended_by uuid null`, `reason text null`;
- `created_at timestamptz`, `updated_at timestamptz`.

Integrity:
- composite FK `(team_id, tenant_id) -> sports_teams(id, tenant_id)`;
- composite FK `(member_id, tenant_id) -> sports_members(id, tenant_id)`, only after confirming the exact existing unique key and compatible types in the live catalog;
- active rows require `ended_at is null`; ended/revoked rows require a valid end timestamp and actor according to the finalized transition contract;
- partial unique index on `(tenant_id, team_id, member_id) where status='active'`;
- indexes for tenant/team/status and tenant/member/status.

Membership is historical. Rejoining creates a new row; it does not overwrite the previous membership interval. A member can belong to multiple teams only if the sport/tenant policy explicitly allows it; do not impose a tenant-wide single-team rule in the shared core.

### 2.3 `sports_competitions`

Purpose: shared identity and lifecycle of a competition.

Logical fields:
- `id uuid`, `tenant_id uuid`;
- `name text`, `sport_code text`;
- `status text`: `draft | registration_open | registration_closed | in_progress | completed | cancelled | archived`;
- `starts_at timestamptz null`, `ends_at timestamptz null`;
- `created_by uuid`, `created_at timestamptz`, `updated_at timestamptz`.

Integrity:
- unique `(id, tenant_id)`;
- `ends_at >= starts_at` when both are present;
- index `(tenant_id, sport_code, status, starts_at)`.
- Rules for season, venue, age/gender category, and competition format remain deferred until their shared reference entities and controlled vocabularies are inventoried.

### 2.4 `sports_competition_teams`

Purpose: registration/entry of a team in a competition.

Logical fields:
- `id uuid`, `tenant_id uuid`, `competition_id uuid`, `team_id uuid`;
- `status text`: `pending | registered | withdrawn | disqualified`;
- `registered_at timestamptz null`, `decided_by uuid null`, `decision_at timestamptz null`, `decision_note text null`;
- `created_at timestamptz`, `updated_at timestamptz`.

Integrity:
- composite FKs to competition and team using tenant ID;
- unique `(id, tenant_id)`;
- one current entry per `(tenant_id, competition_id, team_id)`; history/withdrawal should be represented by state transitions or a separate append-only entry history, not duplicate current rows;
- index `(tenant_id, competition_id, status)` and `(tenant_id, team_id, status)`.

A team may participate only in a competition with the same `sport_code`. Enforce this with a database trigger or normalized sport reference strategy after deciding whether `sport_code` is an immutable code or FK; application-only validation is insufficient.

### 2.5 `sports_matches`

Purpose: shared identity and lifecycle of a scheduled contest between teams.

Logical fields:
- `id uuid`, `tenant_id uuid`, `competition_id uuid null`;
- `home_team_id uuid`, `away_team_id uuid`;
- `scheduled_at timestamptz null`, `status text`: `scheduled | in_progress | completed | postponed | cancelled`;
- `created_by uuid`, `created_at timestamptz`, `updated_at timestamptz`.

Integrity:
- `home_team_id <> away_team_id`;
- composite FKs for competition and both teams;
- unique `(id, tenant_id)`;
- when `competition_id` is present, both teams must have a current `registered` entry in that exact competition;
- both teams and competition must have the same sport code;
- index `(tenant_id, competition_id, scheduled_at, status)`, plus team-oriented schedule indexes.

Sport-specific match details (sets, periods, rounds, heats, scorecards, and discipline-specific result validation) must reference `(match_id, tenant_id)` and remain in the sport module. Shared core does not define scoring semantics.

## 3. Assignment relations — dependent on shared identities

Assignments are introduced only after the resource relations above are accepted and replayed in a disposable PostgreSQL 17 database.

### 3.1 `sports_team_assignments`

Logical fields:
- `id uuid`, `tenant_id uuid`, `team_id uuid`;
- `user_id uuid` (authorization principal; must match `auth.uid()` for self-service transitions);
- `member_id uuid null` (optional profile linkage, never the authorization principal);
- `assignment_role text` from a controlled role catalogue;
- `status text`: `pending | active | ended | revoked`;
- `valid_from timestamptz`, `valid_until timestamptz null`;
- `assigned_by uuid`, `ended_by uuid null`, `ended_at timestamptz null`, `reason text null`;
- `created_at timestamptz`, `updated_at timestamptz`.

Constraints:
- composite FK `(team_id, tenant_id) -> sports_teams(id, tenant_id)`;
- optional composite FK `(member_id, tenant_id) -> sports_members(id, tenant_id)`, after catalog verification;
- `valid_until > valid_from` when bounded;
- lifecycle consistency checks;
- partial unique index on `(tenant_id, team_id, user_id, assignment_role) where status='active'`;
- indexes supporting tenant/resource/principal/current-time authorization lookups.

### 3.2 `sports_competition_assignments`

Same principal, lifecycle, actor, and validity contract, with `competition_id` and a composite FK to `sports_competitions(id, tenant_id)`. Its role catalogue is competition-specific; a team assignment must never implicitly authorize competition operations.

### 3.3 Match officials

Do not create `sports_match_assignments` until the existing sport-specific official lifecycle is reconciled. Existing volleyball source distinguishes `first_referee`, `second_referee`, `line_judge`, and `scorer`, and states `assigned/accepted/declined/replaced`. Those values cannot be silently collapsed into generic `referee/scorer` or `active/ended`. A versioned adapter must preserve duty and state, with an explicit decision on whether acceptance is required before operational access.

## 4. Audit contract

Assignment and membership transitions must append an audit event with:
- tenant, resource type and ID;
- principal user ID and optional profile member ID;
- old/new status and role;
- validity interval;
- actor ID, timestamp, and bounded reason.

Audit is append-only for application roles. No private contact data, birth dates, national identifiers, or encrypted envelope contents belong in operational audit payloads. Audit rows also carry tenant identity and are queried under tenant-scoped access.

## 5. RLS and authorization contract

RLS policy implementation is intentionally deferred until the live helper/role contract is reconciled. The following are mandatory:
- derive principal identity from `auth.uid()`; never trust a caller-supplied `user_id` as proof of identity;
- verify active tenant membership and exact resource tenant on every read/write;
- owner/admin tenant-wide authority is limited to that active tenant;
- coach, referee, and staff access is assignment-scoped, not tenant-role-wide;
- member access is restricted to their own permitted records and public data;
- list queries filter authorized resource IDs in SQL, not after fetching tenant-wide rows;
- missing helper/table, malformed assignment, expired/revoked assignment, or query failure denies access;
- authenticated direct SQL and API routes must produce identical allow/deny decisions;
- no `service_role` bypass for user-facing authorization decisions.

Any SECURITY DEFINER function must have a fixed safe search_path, minimal ownership/grants, explicit tenant and principal checks, and negative tests. Prefer invoker semantics where feasible.

## 6. Migration dependency graph

1. Reconcile current tenant/member keys, roles, helper functions, grants, and RLS policies from the live catalog.
2. Add shared teams and historical team membership.
3. Add shared competitions and team entries.
4. Add shared matches and cross-resource integrity checks.
5. Add sport-module adapters/extensions; preserve module-specific scoring and official duties.
6. Add team and competition assignments plus append-only audit.
7. Add official adapter only after duty/status policy decisions.
8. Wire trusted assignment query layer and replace role-only API gates.
9. Run disposable PostgreSQL 17 full replay, catalog diff, SQL integration tests, and API tests.
10. Obtain separate explicit approval before any production migration.

Each step must be a uniquely timestamped forward migration. Never insert historical ledger rows manually or modify a historical source file to imply it matches already-applied production state.

## 7. Required test cases

### Tenant integrity
- FK rejects team/member/competition/match/entry references crossing tenant boundaries;
- changing `tenant_id` after creation is rejected;
- matching UUID from another tenant never resolves an authorized resource.

### Lifecycle and uniqueness
- multiple current coaches/roles can coexist on a team;
- same user can hold distinct roles on different teams;
- duplicate active same-role assignment is rejected;
- ended/revoked/future/expired assignments cannot authorize;
- historical membership remains queryable without being treated as active.

### Competition and match integrity
- wrong-sport team registration is rejected;
- duplicate active team entry is rejected;
- match cannot use the same team twice;
- match in a competition requires both teams registered there;
- withdrawn/disqualified entries cannot be used for a new match.

### Authorization parity
- active owner/admin is tenant-bound;
- coach/referee/staff without exact assignment is denied;
- assignment for another team/competition is denied;
- caller cannot impersonate a different `user_id`;
- direct authenticated SQL and API agree for every positive and negative case;
- unavailable authorization dependency returns deny/503, never legacy role-only fallback.

### Official adapter
- every duty/status mapping has an explicit test;
- scorer does not inherit referee-only capability and vice versa;
- declined/replaced official is denied;
- match A assignment cannot authorize match B.

## 8. Deferred decisions (must not be guessed)

- whether team names are unique within tenant or per sport;
- whether one athlete may have concurrent active memberships in multiple teams;
- exact controlled `sport_code` catalogue and immutability;
- whether competitions require season, venue, age/gender category, or sanctioning body references;
- whether withdrawn competition entries are reactivated or replaced with a new entry history row;
- official acceptance requirement and duty-to-capability mapping;
- whether team/competition assignment roles are globally shared or extended by sport modules.

These decisions must be settled from the product requirements and existing schema inventory before executable migrations are authored.

## 9. Execution boundary

This is a logical schema contract, not SQL DDL. No live database object, migration ledger, ACL, secret, API route, or production setting was changed. No SQL replay, automated test, TypeScript, lint, build, or browser runtime was run. PR #37 remains open and Draft.
