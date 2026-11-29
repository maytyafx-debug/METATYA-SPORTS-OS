# Shared Sports Assignment Temporal Integrity, Delegation & Conflict Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** additive design contract; product and schema decisions remain open  
**Execution:** documentation only

## 1. Relationship to existing contracts

This document extends, and does not replace:
- `docs/TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md`
- `docs/COMPETITION_REGISTRATION_REVIEW_AND_DISCIPLINARY_AUTHORIZATION_CONTRACT_2026-11-29.md`
- `docs/COMPETITION_PARTICIPANT_LIFECYCLE_AND_IMMUTABLE_HISTORY_CONTRACT_2026-11-29.md`
- `docs/SHARED_MATCH_PARTICIPANT_AND_TEAM_LINEUP_CONTRACT_2026-11-28.md`
- `docs/VOLLEYBALL_SHARED_CORE_ADAPTER_AND_CUTOVER_CONTRACT_2026-11-28.md`

The existing assignment contract already proposes separate tenant-aware team and competition assignment relations, multiple people and roles, effective dates, revocation, and match-official separation. This document resolves additional temporal and governance rules; it does not claim those proposed relations exist in the live database.

## 2. Assignment is a dated authorization grant, not a profile label

An assignment is a tenant-scoped, resource-scoped, time-bounded grant connecting:
- one authenticated principal;
- one exact resource (team, competition, match or separately governed case);
- one controlled duty/assignment role;
- an explicit set of action capabilities;
- one effective interval;
- one lifecycle and provenance record.

A person's display title, member profile, team membership, or tenant role does not create an assignment. An assignment does not create tenant membership and cannot survive its loss as an authorization source.

The authenticated principal (`user_id`) is the security subject. A linked sports member profile (`member_id`) is descriptive/domain identity only and must never be used to authenticate or impersonate the principal.

## 3. Resource scope and non-inheritance

Use real resource-specific relations and foreign keys; do not replace them with an unconstrained polymorphic `scope_type/scope_id` table.

- Team assignment grants only the explicitly listed operations on that team.
- Competition assignment grants only the explicitly listed operations on that competition.
- Match-official assignment grants only the explicitly listed duties/actions on that exact match.
- Case/appeal assignment, if implemented, grants access only to that exact case and its approved evidence packet.

No implicit inheritance is allowed:
- competition assignment does not automatically grant access to every team or match in the competition;
- team assignment does not automatically grant competition registration-review authority;
- match-official assignment does not grant team roster management or competition-level disciplinary authority;
- assignment to one team, competition, match or case does not authorize sibling resources.

If product policy requires a parent assignment to cover child resources, define an explicit, versioned capability-to-resource expansion rule, show the derived scope in authorization decisions, and test revocation propagation. Default behavior remains no inheritance.

## 4. Effective interval and temporal integrity

Represent assignment validity as a half-open interval: `[valid_from, valid_until)`. A null `valid_until` means no scheduled end. At the exact end instant the assignment is no longer effective.

Required invariants:
1. `valid_from` is required and server-validated.
2. `valid_until`, when present, must be strictly later than `valid_from`.
3. An assignment is effective only when its lifecycle state is active, current time is inside the interval, and the principal has active tenant membership.
4. Future assignments may be recorded but grant no access before `valid_from`.
5. Expired assignments grant no access even if their stored status was not yet normalized.
6. End/revoke operations record an effective end instant and actor; they do not rewrite the original start, principal, resource, role or original grant provenance.
7. A backdated correction is a privileged correction workflow with before/after history, not a normal edit.

### 4.1 Overlap policy

For the same tenant + exact resource + principal + assignment role, overlapping effective intervals are prohibited by default. Sequential reappointments are allowed when intervals do not overlap. Multiple principals and multiple distinct roles on the same resource are allowed.

If a business case requires simultaneous duplicate duties (for example, separate shifts or sub-scopes), the assignment identity must include a validated duty-instance/shift identifier. Do not weaken uniqueness globally or rely on a preflight SELECT alone.

The final PostgreSQL enforcement mechanism (exclusion constraint with a range, transaction-safe lock/trigger, or another proven equivalent) must be selected after checking the live extension/catalog state and migration replay capability. A partial unique index on `status = 'active'` alone is insufficient to prevent overlapping future intervals or stale active rows.

## 5. Lifecycle and immutable history

Proposed current lifecycle states:
- `active`: granted and potentially effective within its interval;
- `ended`: naturally or administratively concluded;
- `revoked`: terminated early by an authorized revocation decision;
- `superseded`: replaced by a later assignment record, with explicit successor reference.

State meanings must remain distinct. Expiry is derived from the interval; it must not depend solely on a background job updating status.

Grant, capability change, role change, resource transfer, extension, early end, revocation and supersession are history events. Do not mutate an assignment row to make it appear that a different person or role held it in the past.

For material changes:
1. close the old interval at the approved effective instant;
2. append a corresponding history event;
3. create a new assignment row for the new principal/role/capability/scope/interval;
4. link old and new records with a supersession/change correlation;
5. persist all records atomically.

A successor row does not inherit authority before its own start time. Historical assignment queries must distinguish “who was assigned at event time” from “who is assigned now”.

## 6. Grant, approval and revocation authority

- Only tenant owner/admin or a specifically delegated assignment manager may grant assignments, and only within the manager's own authority ceiling.
- A manager cannot grant a capability they do not possess or delegate authority broader than their own.
- Granting an assignment to oneself is prohibited by default for sensitive duties; any exception must be explicit policy and independently approved.
- The grantee cannot approve their own grant for sensitive duties.
- Revocation must be available to the authorized grantor/manager and tenant owner/admin, with actor, reason and effective instant recorded.
- Loss, suspension or expiry of tenant membership immediately disables all assignment-derived access; assignment history remains.
- A revoked assignment cannot be reactivated by changing its status. Reappointment creates a new assignment row and provenance.
- A transfer between teams or competitions is two distinct resource-scoped operations, never an in-place resource_id update.

## 7. Capability grants and delegation ceiling

Assignment role labels are descriptive controlled vocabulary; actual authorization uses explicit action capabilities.

For each assignment:
- store or resolve a versioned capability set;
- validate every capability against an approved role-to-capability catalogue;
- prohibit arbitrary client-supplied capability strings;
- record the policy/catalogue version used at grant time;
- evaluate current policy and revocation at command time;
- ensure a role update cannot silently add capabilities to historical grants.

Delegation must obey the ceiling rule:

`delegated_capabilities ⊆ grantor_delegable_capabilities ∩ role_allowed_capabilities ∩ resource_allowed_capabilities`

A grantor may delegate only capabilities explicitly marked delegable. Approval, disqualification, appeal adjudication, identity correction, restricted audit access and publication should be non-delegable by default unless governance approves otherwise.

A capability removed from the current policy must fail closed for future commands. Historical audit must preserve what was granted at the time without treating obsolete grants as current authority.

## 8. Multiple roles, people and conflict-of-interest checks

The model must support:
- multiple coaches and support staff on one team;
- multiple operational managers/reviewers on one competition;
- different people holding different duties concurrently;
- one person holding multiple non-conflicting roles where policy permits;
- historical role changes and replacements without overwriting earlier assignments.

Multiple roles do not automatically combine into unrestricted authority. Effective permissions are the intersection of:
1. active tenant capabilities;
2. active assignment scope;
3. assignment capability set;
4. resource lifecycle/policy;
5. conflict-of-interest and separation-of-duties checks.

A principal must be blocked from a decision when they are the applicant, affected participant, guardian/representative, assigned coach/team representative for the affected entry, reporting party or investigator where policy defines a conflict, original decision-maker on an appeal, or otherwise conflicted under the competition rules.

Where two-person approval is required, the two approvals must come from distinct authenticated principals with independently valid assignments. Two roles held by the same person do not satisfy two-person approval.

## 9. Match official assignment remains a distinct model

Do not merge `sports_volleyball_match_officials` into generic team/competition assignments by convenience. The current source-specific duties and lifecycle must be preserved until a lossless shared match-official contract is approved.

A future shared match-official model must separately define:
- match-specific duty catalogue and eligibility;
- assigned / accepted / declined / replaced lifecycle;
- whether acceptance is required before operational actions;
- replacement chain and reason;
- conflict checks and role separation;
- read/write permissions for the assigned official;
- historical proof of who held each duty at match time.

A generic competition assignment cannot stand in for an official assignment to a specific match.

## 10. Authorization evaluation and caching

Every sensitive request must evaluate current authoritative state:
- authenticated principal from the session;
- active tenant membership;
- assignment row and exact resource relationship;
- effective interval and lifecycle state;
- capability and policy version;
- resource state;
- conflict/separation-of-duties rules.

Do not trust a client-supplied assignment ID, role, tenant, actor, validity date or capability list as proof of authority.

If authorization decisions are cached, the cache must be invalidated on assignment grant/change/end/revoke, tenant-membership suspension/removal, capability catalogue change and resource transfer. Cache TTL alone is not a revocation guarantee for sensitive actions; recheck authoritative state at command time.

## 11. Required tests before implementation

1. Two coaches can hold distinct active roles on one team.
2. Multiple staff can be assigned to one competition with distinct capabilities.
3. Same principal/resource/role overlapping intervals are rejected, including future intervals.
4. Sequential non-overlapping reappointments are accepted and history is preserved.
5. Exact `valid_until` instant denies access.
6. Future assignment grants no access before `valid_from`.
7. Expired, ended, revoked and superseded assignments fail closed.
8. Tenant membership suspension immediately disables assignment-derived access.
9. Competition assignment does not authorize unrelated team or match operations.
10. Team assignment does not authorize competition review or appeal adjudication.
11. Match-official assignment does not authorize competition-level disqualification.
12. Grantor cannot delegate capabilities beyond their ceiling.
13. Self-grant and self-approval of sensitive assignments are denied.
14. Two-person approval by two roles of one principal is rejected.
15. Revoke/change races with an in-flight command have deterministic, transaction-safe outcomes.
16. Cached authorization cannot survive a sensitive revocation.
17. Backdated correction creates an auditable correction event and preserves original facts.
18. Cross-tenant principal/resource/assignment combinations fail at database and API boundaries.
19. Transfer closes old assignment and creates a new resource-scoped record; it never mutates resource identity.
20. Historical “assigned at time T” queries return the correct principal and duty.

## 12. Decisions required before DDL/API implementation

- approve the initial controlled duty catalogue for team, competition and match resources;
- decide whether any parent-to-child assignment inheritance is required (default: none);
- decide whether overlapping same-role assignments ever need shift/duty-instance support;
- select and verify the PostgreSQL temporal-overlap enforcement mechanism on the actual PG17 target;
- define which capabilities are delegable and who may grant them;
- define self-assignment exceptions and two-person approval requirements;
- define retention and restricted-reader policy for assignment history;
- complete live table/index/extension/RLS/trigger inventory and repository consumer inventory;
- reconcile source-specific official assignment lifecycle before any shared-table migration.

## 13. Execution boundary

Documentation only. This contract creates no table, index, exclusion constraint, trigger, helper, RPC, API, UI, RLS policy, grant, backfill or production write. It does not change existing assignment code or the live database. No tests, build, migration replay, merge or deployment are claimed or authorized.
