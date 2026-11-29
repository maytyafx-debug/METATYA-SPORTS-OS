# Shared Match, Participant and Team Lineup Contract

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**Status:** Logical model decision proposal; not executable DDL  
**Production changes:** None

## 1. Purpose

Define a reusable, tenant-safe structure for scheduled contests and team lineups across sports, while preserving the distinction between:

- a competition and its approved entrants;
- a scheduled unit (session, heat, station, match);
- a match/contest and the participants competing in it;
- a team's historical membership and the lineup selected for one match;
- common contest lifecycle and sport-specific scoring.

This contract complements, and must be reconciled into, the shared operational model, competition engine DDL design, and volleyball adapter/cutover contract before any migration is drafted.

## 2. Core modeling decisions

### 2.1 A match is not always a home/away pair

The current shared proposal models `sports_matches` with `home_team_id` and `away_team_id`. That is too restrictive as a cross-sport canonical shape: some contests have two sides, while others have multiple entrants, individual entrants, or team entrants without meaningful home/away semantics.

**Decision proposed:** `sports_matches` owns the identity and lifecycle of one contest. A child relation `sports_match_participants` identifies the entrants and their contest-specific side/slot/order. Do not make home/away columns the canonical identity relationship.

A two-team fixture is represented by two match-participant rows with stable side codes such as `home` and `away`. A multi-entrant contest can use `lane_1`, `seed_1`, or another validated slot code. These are labels/positions, not authority or identity.

A match must have the minimum participant count required by its versioned sport/format rules. Do not impose a universal exactly-two constraint.

### 2.2 Approved competition entrant identity is canonical

For a competition-linked match, each match participant must reference exactly one approved competition entrant. The entrant identity must resolve to either one member or one team under the competition's tenant and sport.

The competition engine's registration request remains separate from the approved participant/entry. Approval creates one canonical entrant atomically. Match participants reference that approved identity; they must not point directly to a pending registration.

For a non-competition friendly contest, a match participant may instead reference one direct team or one direct member. Exactly one of the approved competition entrant, direct team, or direct member is populated. A competition-linked match must not use the direct-entrant path.

This allows the same match-participant contract to serve league fixtures, individual head-to-head contests and non-competition fixtures without creating a second participant directory.

### 2.3 Scheduled units and matches are related, not duplicates

The competition engine's `sports_competition_schedule` represents scheduled units such as sessions, heats, matches or stations. It is not itself a match result or participant identity.

**Proposed rule:**
- A match may optionally reference one schedule unit when it is part of a competition schedule.
- The schedule unit owns the authoritative time window, timezone, facility/station and capacity.
- If a match has a schedule reference, do not maintain a separately editable duplicate match time or venue; expose those values through the schedule relation.
- A friendly match outside a competition may carry its own `scheduled_at` and venue until a shared non-competition scheduling primitive is approved.
- A schedule unit may contain multiple matches only if its unit type/capacity rules explicitly permit that; do not assume one schedule slot equals one match.
- A schedule unit of type `heat` or `session` need not create a `sports_matches` row if no head-to-head contest exists.

The current schedule proposal requires `competition_id`. If non-competition scheduling must be shared later, introduce a separately reviewed general schedule-unit contract rather than making competition identity nullable by convenience.

## 3. Proposed canonical relations

Names and fields below are logical proposals. They do not exist in the live catalog unless independently verified.

### 3.1 `sports_matches` — contest identity

Minimum logical fields:

- `id uuid primary key`
- `tenant_id uuid not null`
- `competition_id uuid null`
- `round_id uuid null`
- `schedule_id uuid null`
- `match_code text null`
- `sport_code text not null`
- `status text`: `draft | scheduled | in_progress | completed | postponed | cancelled`
- `scheduled_at timestamptz null` and `venue text null` only for standalone/non-schedule-backed matches
- `created_by`, `created_at`, `updated_at`

Required constraints:
- unique `(id, tenant_id)`;
- composite tenant FK to competition and round; round must belong to the same competition;
- optional schedule FK must match both tenant and competition;
- `round_id` and `schedule_id` are null for a friendly match without competition;
- a competition-linked match must use the same sport code as its competition;
- a match with schedule_id must not store independently editable time/venue values (enforce with CHECK/trigger or a normalized schedule-only variant);
- status transitions are controlled and audited;
- tenant identity is immutable.

The existing shared contract's `home_team_id` and `away_team_id` should be treated as superseded by the participant relation after this contract is accepted. They must not coexist as independently writable participant identities.

### 3.2 `sports_match_participants` — entrants in a contest

Minimum logical fields:

- `id uuid primary key`
- `tenant_id uuid not null`
- `match_id uuid not null`
- `competition_participant_id uuid null`
- `team_id uuid null`
- `member_id uuid null`
- `side_code text null`
- `slot_code text null`
- `sequence_no integer null`
- `seed integer null`
- `status text`: `confirmed | withdrawn | disqualified | did_not_start`
- `created_at timestamptz`

Identity XOR:
- exactly one of `competition_participant_id`, `team_id`, or `member_id` is non-null;
- if `competition_id` is non-null on the match, only `competition_participant_id` is permitted;
- if `competition_id` is null, only direct `team_id` or `member_id` is permitted;
- a competition participant must belong to the same competition and tenant as the match;
- direct team/member must belong to the same tenant and sport as the match;
- duplicate entrant identity within one match is rejected;
- slot/side uniqueness is conditional on the sport/format rules, not globally assumed.

Use composite FKs for every tenant-owned relation. Add a composite unique key on the participant relation suitable for tenant/competition-scoped references.

The exact competition participant table must be reconciled with the competition engine's registration/participant model before DDL. Do not add a second `sports_competition_entries` master table as a shortcut.

### 3.3 `sports_match_lineup_members` — member selection for a team entrant

A team match lineup is not a team membership and not a competition registration. It is the selection of eligible members of a participating team for one match.

Minimum logical fields:

- `id uuid primary key`
- `tenant_id uuid not null`
- `match_id uuid not null`
- `match_participant_id uuid not null` — must identify a team entrant in this match
- `team_membership_id uuid not null` — exact historical membership interval
- `lineup_status text`: `selected | starter | substitute | withdrawn | unavailable`
- `sequence_no integer null`
- `created_at timestamptz`, `updated_at timestamptz`

Integrity:
- composite FK to the exact match participant and tenant;
- composite FK to the exact team membership and tenant;
- enforce that the match participant's team equals the membership's team;
- membership must be valid for the match's effective date/time; for a scheduled match, use the schedule time, otherwise the match scheduled_at;
- the selected member must be active/eligible under sport-specific roster policy;
- no duplicate membership in the same match lineup;
- line-up capacity, starters/substitutes, position and role constraints belong to a versioned sport adapter;
- a lineup edit must not mutate the underlying team membership interval.

For sports where a team entrant does not use member-level lineups, no lineup rows are required. For individual entrants, the match participant itself is sufficient.

### 3.4 Sport-specific lineup extension

The volleyball adapter may retain its domain fields in a relation keyed to the generic lineup row:

- `jersey_number`
- `position`
- `is_captain` only if captaincy is defined for that match selection, otherwise keep captaincy on the team-membership detail
- any future sport-specific role/position values

The generic core must not contain volleyball position codes, jersey constraints, set scoring or discipline-specific eligibility logic.

A decision is required on captaincy semantics: a captain can be a team-level designation, a match-lineup designation, or both with distinct meaning. Do not map one to the other without evidence.

## 4. Cross-entity invariants

A valid competition match requires all of the following:

1. Match, competition, round and schedule belong to the same tenant.
2. Round and schedule belong to the match's competition.
3. Every match participant references an approved entrant in that competition.
4. Each entrant is currently eligible for the competition and is not withdrawn/disqualified.
5. Team entrants have a current registered team entry; individual entrants have an approved participant entry.
6. All entrants and match share the same sport code.
7. The number and type of entrants satisfy the competition format's versioned rules.
8. No entrant appears twice in the same match.
9. If a team lineup is used, every selected member has a valid membership interval in that exact participating team.
10. A lineup cannot introduce a member from another tenant, team, or unapproved entrant.
11. A completed/certified result cannot be changed through ordinary roster editing; correction follows a separately audited result/lineup correction workflow.

For non-competition matches, rules 2–5 are replaced by direct same-tenant/same-sport entrant validation. Such a match must not accidentally become a competition result or appear in competition standings.

## 5. Mapping from current volleyball source

| Source field/relation | Canonical destination |
|---|---|
| `sports_volleyball_matches.id, tenant_id` | `sports_matches.id, tenant_id` where safe to preserve |
| `competition_id` | `sports_matches.competition_id` |
| `event_id` | Preserve as a distinct optional event association; add an explicit shared match-event relation/column before DDL |
| `home_team_id` | One `sports_match_participants` row with side_code `home` |
| `away_team_id` | One `sports_match_participants` row with side_code `away` |
| `scheduled_at, venue` | Direct match fields only when no schedule unit exists; otherwise schedule unit is authoritative |
| `stage_name, round_number, pool_code, match_number` | Shared round link where deterministic; remaining values in volleyball match details |
| `best_of, result_status, notes` | Volleyball match extension |
| `sports_volleyball_match_rosters` | `sports_match_lineup_members` + volleyball lineup detail |
| `team_id, member_id` in roster | Map through exact canonical team participant and historical team-membership interval |
| `jersey_number, position, is_starter` | Volleyball lineup detail; `is_starter` maps to generic `lineup_status=starter` only after semantics are confirmed |
| `sports_volleyball_match_sets` | Remains authoritative volleyball score detail, referencing canonical match |
| `sports_volleyball_match_officials` | Remains source-specific pending a lossless official-assignment adapter |

The source currently stores home/away team IDs directly and its roster row references match, team and member separately. A migration must validate that each roster team is one of the match's two entrants and that each member belongs to that team at match time. Existing database constraints/triggers must be inventoried in full before any mapping is accepted.

The source migration's score submission and result approval functions remain volleyball-specific transactional behavior. They must be adapted to canonical match identity without weakening atomic score+audit+status updates.

## 6. API contract implications

Existing route payloads can remain compatible while the persistence model changes behind a repository boundary.

- Team roster endpoint continues returning the existing player fields, but queries canonical membership + volleyball detail.
- Match roster endpoint resolves the match's team participant and exact membership interval before writing.
- A request cannot choose arbitrary `team_id` independently of the match participant.
- Bulk roster writes must validate every row and commit atomically.
- Duplicate member rows, wrong-team rows, cross-tenant rows, ended membership rows and non-participant team rows must fail closed.
- Current broad role-only route checks are not accepted as final authorization. Use the assignment-scoped authorization contract for exact team/match scope.
- Direct database access and API must share the same authorization outcome.

## 7. Transaction and concurrency requirements

The following operations must be transactional:

- create a match and its initial participants;
- attach a match to a competition round/schedule;
- add/remove/replace match participants;
- submit or replace a lineup batch;
- validate membership interval against the authoritative match time;
- lock roster state at the configured competition/match lifecycle boundary;
- submit/correct score with result audit;
- approve/reject a result.

Concurrency safeguards:
- unique constraints for duplicate match entrant and duplicate lineup membership;
- transaction locks or serializable/explicit locking for lineup capacity and slot/jersey conflicts;
- optimistic version numbers for concurrent lineup edits;
- idempotency keys for commands that may be retried;
- no partial roster writes if one row fails;
- no preflight SELECT as the sole protection against overlapping schedule/official/member assignments.

## 8. Compatibility and rollout

1. Reconcile this contract with the competition engine's schedule and participant schema.
2. Add the missing shared match participant and lineup identities in a disposable PostgreSQL 17 design/replay branch only after approval.
3. Preserve source volleyball UUIDs only if collision and tenant integrity checks prove safe.
4. Backfill match participants from home/away fields and map roster rows to exact historical membership intervals.
5. Quarantine rows where team/roster relationships or historical membership time cannot be proven.
6. Read-compare old and new shapes; do not merge results from both stores into one response.
7. Keep one write authority per resource family; no dual-write.
8. Switch API persistence behind a server-controlled adapter after parity and authorization tests pass.
9. Retain legacy source tables read-only through an approved audit window.
10. Drop legacy relations only in a separate, explicitly approved migration after verified backup/restore and complete consumer inventory.

## 9. Required tests

- two-team home/away match maps to exactly two match-participant rows;
- multi-entrant format supports more than two entrants where configured;
- individual entrant and team entrant cannot be confused;
- competition match cannot reference a pending registration;
- withdrawn/disqualified entrant cannot be added to a new match;
- match participant cannot cross tenant or sport;
- duplicate entrant in one match rejected;
- match schedule/round must belong to same competition;
- direct friendly participant path is rejected for competition-linked match;
- lineup member must belong to the exact participating team;
- ended or future membership interval cannot be used at match time;
- lineup does not mutate team membership;
- one invalid lineup row rejects the entire batch;
- concurrent lineup updates cannot exceed sport-specific capacity;
- score correction and audit remain atomic;
- API and direct authenticated database allow/deny matrices match;
- legacy volleyball API response shape remains stable through adapter cutover.

## 10. Decisions still open before DDL

1. Whether the canonical competition participant row already supports team entrants without duplication; reconcile exact DDL and constraints.
2. How match `event_id` is represented and how event/competition parent consistency is enforced.
3. Whether schedule-backed matches may store an independent venue override or must inherit schedule venue strictly.
4. Whether a match may have more than two entrants for any initial supported format and the format-specific minimum/maximum rules.
5. Whether match participants may be replaced after a match starts, and the audit/lifecycle semantics.
6. Whether membership validity is checked at scheduled start, actual start, or an explicitly captured eligibility instant.
7. Whether captaincy is team-level, match-level or both.
8. Whether `is_starter` is equivalent to a generic lineup status or requires an independent sport-specific flag.
9. How legacy inactive memberships without reliable end timestamps are represented.
10. Whether direct non-competition individual matches are in initial scope.

## 11. Status

This document is a design contract proposal only. It creates no migration, table, API, RPC, UI, feature flag, backfill or production write. No tests, build, migration replay, merge or deployment are claimed.
