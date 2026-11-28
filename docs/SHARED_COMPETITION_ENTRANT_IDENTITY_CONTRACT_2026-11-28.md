# Shared Competition Entrant Identity Contract

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** Canonical identity design decision; not executable DDL  
**Production changes:** None

## 1. Purpose

Define one stable identity for every approved entity entering a competition, whether the entrant is an individual member or a team. Registration requests, competition entries, match participants, standings and result projections must resolve to that identity without creating parallel participant directories or relying on polymorphic references that cannot be protected by foreign keys.

This contract reconciles the shared competition model, the team-entry relation, the registration lifecycle and the match-participant contract. It does not assert that any proposed relation already exists in the live database.

## 2. Canonical decision

### 2.1 One approved entrant identity

The canonical identity is a single competition-scoped record, logically named `sports_competition_entrants`.

It represents one approved entry in one competition, not a person, team, registration request, match participant or result.

Logical minimum fields:

- `id uuid primary key`
- `tenant_id uuid not null`
- `competition_id uuid not null`
- `entrant_type text not null`: `individual | team`
- `member_id uuid null`
- `team_id uuid null`
- `status text not null`: `pending | approved | withdrawn | disqualified | rejected` (only approved rows are eligible for competition participation)
- `registration_request_id uuid null` (unique when present; exact FK target must be reconciled with the existing registration engine)
- `approved_at timestamptz null`, `approved_by uuid null`
- `created_at timestamptz not null`, `updated_at timestamptz not null`
- immutable tenant, competition and entrant identity after approval; changes require a controlled audited correction/replacement workflow.

Identity invariant:
- `entrant_type='individual'` requires exactly one `member_id` and null `team_id`.
- `entrant_type='team'` requires exactly one `team_id` and null `member_id`.
- the referenced member/team, competition and entrant must share the same tenant and sport.
- one active approved entrant for a given member or team in a competition; historical withdrawn/rejected rows remain auditable.
- a team entrant is one team in one competition; its roster is not copied into the entrant row.

The canonical entrant ID is the only competition-entry identity consumed by matches and downstream competition projections.

### 2.2 Registration request is not an entrant

A registration request is an application/command record and has its own lifecycle. It must not be used as a match participant or standings identity.

A request contains exactly one requested subject:
- individual request: `member_id` populated, `team_id` null;
- team request: `team_id` populated, `member_id` null.

The request may be submitted, reviewed, approved, rejected, withdrawn or returned for correction. Approval must atomically create or activate exactly one canonical entrant and link the request to it. Repeated approval is idempotent and must not create duplicate entrants.

Pending, rejected, withdrawn or otherwise unapproved requests never qualify as entrants. A request must not be promoted by a client-side status update or by writing directly to a participant relation.

Before implementation, inspect the existing registration engine and reuse its request identity and approval workflow. If it already has an approved canonical participant/entry record, that record must be evaluated as the canonical parent rather than creating a second master table. The name `sports_competition_entrants` is a logical target name, not authorization to duplicate an existing table.

### 2.3 Relationship to `sports_competition_teams`

The proposed `sports_competition_teams` relation must not remain a second independent identity authority.

If retained for compatibility or team-specific entry attributes, it becomes a one-to-one team-entry detail/adapter keyed by the canonical `entrant_id`, with a unique constraint on that key. It may carry team-only metadata, but must not independently own approval status, competition identity or a second team-entry lifecycle.

If existing source code expects `sports_competition_teams`, preserve its API shape through a repository adapter or compatibility view after verifying view security and write behavior. Do not dual-write the compatibility surface and canonical entrant table.

If the source inventory proves that `sports_competition_teams` already is the approved canonical record and registration supports individual entries in a separate approved record, do not simply add this proposed table. First document a lossless consolidation plan and prove how both types can share one FK-addressable identity.

## 3. Match participant contract

The `sports_match_participants` relation references the canonical entrant for competition matches:

- `id uuid primary key`
- `tenant_id uuid not null`
- `match_id uuid not null`
- `competition_entrant_id uuid not null` for competition-linked matches
- optional `side_code`, `slot_code`, `sequence_no`, `seed`
- participant lifecycle/status fields appropriate to the match.

For a match whose `competition_id` is not null:
- `competition_entrant_id` is mandatory;
- direct `member_id` and `team_id` identity columns are forbidden;
- entrant competition and tenant must equal the match competition and tenant;
- entrant status must be `approved` at match admission and remain eligible under the competition lifecycle policy;
- the same entrant cannot occur twice in one match.

For a non-competition friendly match, direct member/team participants may be supported only as a separate explicitly typed path, with exactly one subject populated. Such rows are not competition entrants and cannot flow into competition standings or official competition results.

A team lineup references the exact team-type match participant and a historical team-membership row. It does not create or modify a competition entrant.

## 4. Competition, team and sport integrity

Every FK between tenant-owned relations must carry tenant identity, preferably through composite unique keys and composite foreign keys.

The following invariants must be enforced at the database boundary and repeated in trusted server commands:
1. Entrant, competition and subject belong to the same tenant.
2. Entrant subject type matches the populated subject FK.
3. Subject sport matches the competition sport.
4. Team entrant references a valid shared team; individual entrant references a valid member.
5. An entrant cannot be moved to another competition by changing its competition ID.
6. Approval is an audited state transition with actor and timestamp.
7. Withdrawn/disqualified entries cannot be newly admitted to a match.
8. Historical entrants remain queryable without being treated as currently eligible.
9. Cross-tenant IDs and caller-supplied principal IDs never establish authorization.
10. All reads and writes are tenant-scoped and subject to RLS/API authorization parity.

Where a cross-row invariant cannot be represented by a declarative constraint, use a narrowly scoped transactional database function/trigger with a fixed safe search path and explicit authorization checks. Do not rely on a preflight SELECT alone.

## 5. Registration approval transaction

Approval must be one atomic operation:

1. Resolve authenticated actor from the trusted session.
2. Lock the registration request and relevant competition/subject rows.
3. Verify active tenant membership and permission to review this competition.
4. Verify request is in a reviewable state and its XOR subject is valid.
5. Verify subject and competition tenant/sport consistency and eligibility.
6. Check for an existing active entrant for the same subject/competition.
7. Create or reuse the single canonical entrant under an explicit idempotency rule.
8. Record request decision, entrant link, approver and timestamp.
9. Append an audit event without private personal data.
10. Commit all state changes together.

Any failed validation aborts the entire operation. Duplicate concurrent approvals must converge to one entrant via database uniqueness/locking, not application timing.

## 6. Downstream ownership and projections

| Consumer | Authoritative identity |
|---|---|
| Registration review | registration request ID |
| Approved competition entry | canonical competition entrant ID |
| Team entry metadata | canonical entrant ID via one-to-one team detail |
| Match participant | canonical competition entrant ID |
| Team lineup | match participant ID + exact historical team membership ID |
| Competition standings | canonical entrant ID |
| Result record/projection | match/result identity linked to canonical entrant ID |
| Public feed | approved and explicitly published projection; expose only permitted public fields |

A member or team may participate in many competitions over time, producing distinct entrant IDs per competition. The member/team identity remains owned by the shared member/team core. No copied profile or team master record is created per competition.

Results and standings must not infer an entrant from display name, jersey, team label, member ID alone or a request ID. They resolve through the canonical entrant identity.

## 7. Compatibility and cutover

1. Inventory all current competition registration tables, constraints, triggers, RPCs, API routes, consumers and public projections.
2. Confirm whether an approved participant/entry parent already exists and whether team and individual entry can both be represented by it.
3. Compare its tenant, competition, subject XOR, lifecycle, audit and FK semantics against this contract.
4. Select exactly one canonical identity relation; document any rename/adapter/view strategy without parallel write authorities.
5. Backfill only after deterministic mappings and uniqueness checks are proven; quarantine ambiguous or duplicate historical rows.
6. Map every competition match participant to an approved canonical entrant.
7. Compare counts, identity mappings, statuses, standings and public projections before cutover.
8. Keep the old source read-only for a separately approved audit window; no dual-write.
9. Deprecate compatibility relations only in a separately approved forward migration after consumer inventory and verified backup/restore.

No DDL or migration should be authored until the source inventory and live catalog are reconciled and a disposable PostgreSQL 17 replay plan is approved.

## 8. Required tests

- individual registration request accepts member only; team request accepts team only;
- both-null and both-populated request subjects are rejected;
- approval creates exactly one entrant and is idempotent;
- concurrent duplicate approvals cannot create duplicate entrants;
- pending/rejected/withdrawn request cannot be used as match participant;
- individual entrant cannot resolve to a team and vice versa;
- wrong-tenant and wrong-sport subject/competition combinations are rejected;
- duplicate active entrant for same subject/competition is rejected;
- team detail cannot exist without exactly one canonical team entrant;
- competition match participant requires an approved entrant from the same competition;
- friendly direct participant cannot be attached to a competition match;
- withdrawn/disqualified entrant cannot join a new match;
- lineup membership must belong to the exact participating team at the effective match time;
- standings and results resolve to entrant IDs, never names or registration request IDs;
- RLS and API allow/deny matrices match across tenants and roles;
- approval failure leaves no partial entrant, request transition or audit inconsistency;
- legacy API response shape remains stable through the adapter.

## 9. Open gates before executable schema

- Exact existing registration request and approved participant table names/columns/constraints.
- Whether the existing registration model already provides a common FK-addressable approved identity.
- Exact semantics and current consumers of `sports_competition_teams`.
- Whether one member/team may hold multiple simultaneous entries in the same competition under different categories, divisions or events. If so, uniqueness must include the validated category/division scope.
- Whether a team can submit multiple squads/entries in one competition; if so, model each squad as an explicit entrant subject rather than weakening uniqueness.
- Withdraw/re-entry policy and whether re-entry creates a new entrant identity or reactivates a prior one.
- Eligibility snapshot timing and correction process after competition start.

These decisions must be resolved from source evidence, not guessed.

## 10. Execution boundary

This file is a logical contract only. It creates no database object, migration, API, RPC, UI, backfill, feature flag or production write. No tests, TypeScript, lint, build, migration replay, merge or deployment are claimed.
