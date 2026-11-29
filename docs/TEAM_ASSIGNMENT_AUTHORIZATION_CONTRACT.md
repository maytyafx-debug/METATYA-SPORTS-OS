# Team and Competition Assignment Authorization Contract

**Status:** Design contract / proposal only  
**Scope:** Shared Sports OS core, reusable across sports tenants  
**Safety:** This document does not authorize or perform a live database migration, data backfill, merge, or deployment.

## 1. Purpose

Tenant membership answers *which organization* a person belongs to and their broad tenant role. It does not, by itself, authorize access to every team, competition, or match in that tenant.

Operational authorization must combine:

1. authenticated user identity;
2. active tenant membership;
3. tenant-level capability;
4. an active assignment to the exact operational resource;
5. the action-specific capability of that assignment;
6. resource and tenant consistency enforced by database constraints/RLS.

Owner/admin tenant-wide powers remain explicit and auditable. Coach, referee, staff, and other operational roles are not implicitly tenant-wide.

## 2. Canonical assignment model

Use separate, strongly constrained tables rather than a polymorphic `scope_type/scope_id` table. Separate tables preserve real foreign keys and tenant-consistent relationships.

### 2.1 `sports_team_assignments`

Proposed fields:

- `id uuid primary key`
- `tenant_id uuid not null`
- `team_id uuid not null`
- `user_id uuid not null references auth.users(id)` — the authenticated principal whose permissions are evaluated
- `member_id uuid null` — optional link to the person's sports member profile; not an authorization identity
- `assignment_role text not null` — controlled vocabulary, initially `head_coach`, `assistant_coach`, `team_manager`, `medical_staff`, `analyst`, `other`
- `status text not null` — `active`, `ended`, `revoked`
- `valid_from timestamptz not null`
- `valid_until timestamptz null`
- `assigned_by uuid null references auth.users(id)`
- `ended_by uuid null references auth.users(id)`
- `ended_at timestamptz null`
- `reason text null`
- `created_at/updated_at timestamptz`

Required invariants:

- composite foreign key `(team_id, tenant_id)` to the team's matching unique key;
- `valid_until is null or valid_until > valid_from`;
- active means status is active, current time is within the validity window, and the user's tenant membership is active;
- assignment changes are append-preserving: end/revoke the old row and create a new row; do not rewrite history to disguise a prior assignment;
- prevent duplicate concurrent active assignments for the same `tenant_id + team_id + user_id + assignment_role` with a partial unique index, while allowing multiple people and multiple roles per team.

### 2.2 `sports_competition_assignments`

Same identity, lifecycle, audit, and tenant rules, with `competition_id` instead of `team_id`. Initial roles may include `competition_director`, `technical_delegate`, `registrar`, and `operations_staff`.

### 2.3 Match officials

The volleyball module already defines `sports_volleyball_match_officials`. Do not create a duplicate generic table until the cross-sport match/event model is reconciled.

For the current table, preserve its official-role vocabulary and lifecycle, but require:
- tenant membership of the assigned principal;
- role eligibility (referee for referee duties; explicitly authorized staff for scorer duties);
- assignment to the exact match;
- only authorized tenant managers may create, replace, or revoke assignments;
- the assigned official may read their own assignment and perform only the actions explicitly permitted for that official role.

A future shared match-assignment table may replace sport-specific tables only through a separately reviewed migration and compatibility plan.

## 3. Authorization contract

### Tenant-wide capabilities

- `owner/admin`: tenant-wide operational management, subject to sensitive-data restrictions and audit.
- `referee`: no blanket team-management capability; match operations require an active assignment to that match.
- `coach`: no blanket tenant-wide roster/team access; team operations require an active assignment to that team.
- `staff`: no blanket access; requires the appropriate team, competition, or match assignment.
- `member`: own portal and explicitly public/own records only.

The role matrix in `lib/tenancy/permissions.ts` remains the canonical application capability vocabulary. Assignment-scoped checks are additional predicates, not a replacement for role/capability checks.

### Required decision predicate

An operation is allowed only if all applicable conditions are true:

`authenticated && activeTenantMembership && tenantCapability && activeAssignment(scope, role) && resourceTenantMatches`

For owner/admin operations, the assignment predicate may be bypassed only where the capability explicitly grants tenant-wide administration. Never bypass tenant matching, resource relationship checks, sensitive-data restrictions, or audit requirements.

### Route rules

- Team roster read/write: owner/admin or active team assignment with the relevant capability.
- Competition team registration: owner/admin or active competition assignment with registration capability; team and competition must belong to the same tenant.
- Match roster read/write: owner/admin or active assignment to the match/team with roster capability; every submitted team must be a participant in that match/competition and every member must be an active member of that team.
- Match official operations: owner/admin manages assignments; assigned official sees their own assignment and may submit only role-appropriate match data.
- Listing endpoints must apply scope filters in the database query; do not fetch tenant-wide rows and filter in application memory.

## 4. Database and RLS requirements

1. Enable and force RLS on each assignment table.
2. Use fixed-search-path, narrowly granted helper functions for active assignment checks; helpers must derive identity from `auth.uid()`, never accept a caller-supplied user identity as authority.
3. Check tenant membership and active tenant status inside the helper.
4. Use composite foreign keys for every tenant-owned parent/child relationship.
5. Use `WITH CHECK` as well as `USING` for write policies.
6. Revoke broad direct table privileges where writes must pass through controlled RPCs.
7. Avoid recursive RLS by using carefully owned SECURITY DEFINER helpers with fixed search_path and explicit EXECUTE grants.
8. Keep assignment history immutable to ordinary users; manager changes create a new history row or transition the old row to ended/revoked.
9. Audit actor, target principal, scope, role, prior/new status, validity interval, and reason. Never place private contact data in audit payloads.
10. No migration is executable until migration-ledger reconciliation and disposable PostgreSQL 17 replay succeed.

## 5. Required negative and positive tests

### Identity and tenant isolation
- unauthenticated user denied;
- inactive tenant member denied;
- user assigned in tenant A cannot read or mutate tenant B resources;
- assignment whose team/competition belongs to another tenant rejected by database constraint;
- user-supplied tenant/user IDs cannot impersonate another principal.

### Assignment lifecycle
- active assignment grants only its defined scope and capabilities;
- ended, revoked, expired, or future assignment grants no operational access;
- a coach assigned to team A cannot read or mutate team B;
- an official assigned to match A cannot operate on match B;
- removing a tenant membership immediately removes assignment-derived access;
- concurrent duplicate active assignment is rejected;
- multiple coaches/roles on one team are supported;
- historical assignments remain queryable only by authorized managers/auditors.

### Resource integrity
- a roster cannot contain a member from another tenant;
- a roster cannot contain a member who is not an active member of the selected team;
- a match roster cannot reference a team that is not a participant in the match;
- a competition registration cannot combine a team and competition from different tenants;
- bulk requests are atomic: one invalid row causes no partial write.

### API and RLS parity
For every route, run the same allow/deny matrix through the API and direct authenticated database access. A passing TypeScript unit test alone is insufficient. Include session-level integration tests with at least two tenants and multiple roles.

## 6. Safe implementation sequence

1. Inventory existing team, competition, event, match, member, tenant-membership, and official tables and all read/write routes.
2. Reconcile the existing volleyball official-assignment table with the common identity model.
3. Finalize controlled role/action vocabularies with product owners.
4. Add additive assignment tables and helper functions in a new forward migration; do not edit or replay incompatible historical migrations unchanged.
5. Add API checks and database policies using the same contract.
6. Add positive/negative SQL integration tests and API contract tests.
7. Replay all relevant migrations on a disposable PostgreSQL 17 database and compare schema/catalog state.
8. Only after explicit approval, plan production rollout, backfill, and compatibility handling.

## 7. Known current gaps from source review

- The reviewed volleyball API routes authorize several reads/writes by tenant role alone.
- `canReadVolleyballOperations` is role-based and does not check a team or match assignment.
- The reviewed volleyball schema includes match-official assignments but no general team-staff or competition-assignment tables.
- `lib/tenancy/permissions.ts` gives coach/staff no general event/member/result capabilities, while the unledgered proposed tenant-alignment migration grants broader direct RLS access to some of those tables. This mismatch must be reconciled before any such migration is considered.
- These are source-level findings. They do not prove an exploitable production path; the referenced historical migrations are not confirmed applied to the live database.

## 8. Non-goals

This contract does not authorize changes to the live Supabase database, deployment, PR merge, secret configuration, or production data. It does not define sport-specific technical duties beyond the generic assignment boundary.
