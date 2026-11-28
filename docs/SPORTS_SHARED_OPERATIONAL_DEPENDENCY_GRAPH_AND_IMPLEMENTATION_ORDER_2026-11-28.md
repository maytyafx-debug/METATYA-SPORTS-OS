# Sports OS — Shared Operational Dependency Graph & Implementation Order

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** Consolidated architecture sequencing; no executable changes  
**Production writes:** None

## 1. Purpose

Consolidate the shared operational model, competition engine, participant/registration/result decisions, match/lineup contract, volleyball adapter, authorization contract and bounded consumer inventory into one dependency graph and implementation order.

This document is a sequencing authority for future design work. It does not override the detailed contracts; where those contracts conflict or remain undecided, this document records a blocking decision rather than silently choosing a schema.

## 2. Canonical dependency graph

```text
Tenant + authenticated principal + tenant membership
                    |
                    v
        Sport catalogue / sport identity
                    |
          +---------+--------------------+
          |                              |
          v                              v
   Member identity                 Event identity
          |                              |
          |                              v
          |                     Optional competition parent
          |                              |
          +---------------+--------------+
                          |
                          v
                Shared team identity
                          |
                          v
              Temporal team membership
                          |
                          +-----------------------------+
                          |                             |
                          v                             v
                 Competition identity            Team/coach/staff
                          |                       assignments
                          v
             Categories / rounds / format
                          |
                          v
             Registration request (optional)
                          |
                 approve / reject
                          |
                          v
             Canonical competition entrant
              (individual OR team, XOR)
                          |
             +------------+------------------+
             |                               |
             v                               v
     Competition schedule              Competition officials
             |                          (policy not finalized)
             v
        Shared match identity
             |
             v
       Match participants
       (approved entrant for
        competition matches;
        direct member/team only
        for non-competition matches)
             |
             +---------------------------+
             |                           |
             v                           v
    Team match lineups             Match officials
    (exact membership interval)    (adapter / lifecycle)
             |
             v
     Sport-specific match detail
     and scoring adapter
             |
             v
     Result submission / decision
             |
             v
     Append-only result history
             |
       +-----+----------------------+
       |                            |
       v                            v
  Standings / rankings       Certificates / honors
       |
       v
  Versioned public projection, reports and feeds
```

**Cross-cutting dependencies at every node:** tenant-scoped composite keys/FKs, server-side authorization, RLS parity, auditability, privacy classification, idempotency/concurrency control, observability and recoverability.

The diagram is conceptual. It does not assert that all named relations currently exist.

## 3. Entity ownership and single-source-of-truth matrix

| Domain concept | Canonical owner after target cutover | Extension/consumer boundary | Prohibited duplicate authority |
|---|---|---|---|
| Tenant and tenant membership | Existing tenant core | Authorization context | Sport-local tenant tables |
| Member identity | Existing `sports_members` | Private profile and sport eligibility adapters | Competition-local member copies |
| Sport identity | Existing sport catalogue / approved code registry | Sport modules | Free-text names as stable keys |
| Event | Existing `sports_events` | Competition optional parent; public event projection | Recreated competition event cards |
| Team | Shared `sports_teams` (proposed) | Sport-specific team profile | `sports_volleyball_teams` as a second master |
| Team membership | Shared temporal `sports_team_members` (proposed) | Sport-specific membership attributes | Match roster used as membership |
| Competition | Shared `sports_competitions` (proposed) | Format/rules extension | Sport-local competition master after cutover |
| Competition registration | Shared registration request (proposed) | Public inquiry remains separate | Treating inquiry as an entrant |
| Competition entrant | One canonical approved participant/entry identity | Individual/team typed details | Separate competing participant directories |
| Schedule unit | Competition schedule (proposed) | Facility/station/heat adapter | Duplicate editable schedule times |
| Match | Shared `sports_matches` (proposed) | Sport-specific match detail | Sport-local match master after cutover |
| Match entrant | Shared `sports_match_participants` (proposed) | Side/slot/order adapter | Independent home/away columns and participant rows |
| Team lineup | Shared `sports_match_lineup_members` (proposed) | Sport-specific position/jersey | Rewriting team membership to represent selection |
| Match official | Not yet finalized | Preserve sport-specific duty/status until adapter is approved | Coercing official states to generic active assignment |
| Result | Competition result model (proposed) | Sport-specific scoring adapter | Reusing legacy `sports_results` for team/multi-round results |
| Legacy member-event result | Existing `sports_results` | Existing API, report and public feed | Silent semantic migration to competition records |
| Result audit | Append-only domain history | Shared audit envelope only after lossless mapping | Destructive replacement of detailed sport audit |

## 4. Dependency and implementation order

| Order | Work package | Required predecessor | Output / exit gate |
|---:|---|---|---|
| 0 | Evidence and source closure | Current branch and live catalog snapshot | Full source inventory of migrations, functions, triggers, policies, views, RPCs, APIs, UI, exports and jobs; source/live facts labeled separately |
| 1 | Tenant/security foundation | Order 0 | Verified principal, active tenant membership, role vocabulary, helper functions, RLS/grants and fail-closed behavior; no assumed missing helper |
| 2 | Shared identity primitives | Order 1; existing members and sport catalogue verified | `sports_teams`, temporal `sports_team_members`, tenant-aware constraints and history semantics |
| 3 | Competition identity and event relation | Orders 1–2 | `sports_competitions`, nullable event parent, standalone competition policy, sport/tenant integrity |
| 4 | Competition structure | Order 3 | Categories, rounds, versioned format/rules and eligibility policy |
| 5 | Registration and entrant identity | Order 4 | Separate request and approved entrant; individual/team XOR; atomic approval; team-entry compatibility |
| 6 | Schedule units | Orders 3–5 | Competition schedule, timezone, capacity and collision-safe booking; no unverified facility FK |
| 7 | Match identity and entrants | Orders 5–6 | General match independent of home/away; participant rows referencing approved entrant for competition matches |
| 8 | Team lineup | Orders 2 and 7 | Match lineup references exact temporal team membership and exact team entrant; sport-specific capacity/position adapter |
| 9 | Assignments and officials | Orders 1–3 and 7 | Team/competition/match assignment scopes; official duty/status adapters; assignment-scoped API/RLS parity |
| 10 | Result and audit lifecycle | Orders 5–9 | Versioned metric/score adapters, submit/approve/correct lifecycle, atomic append-only history |
| 11 | Sport-specific modules | Orders 2–10 | Volleyball and other sport extensions reference shared IDs; preserve domain transactions and rules |
| 12 | Projections and consumers | Orders 3–11 | Standings, rankings, certificates, public feed, reports, exports and dashboards are derived from authoritative sources |
| 13 | Cutover and deprecation | All prior gates + verified restore | Rehearsed backfill, parity, staged read/write switch, retention and separate authorized deprecation |

A later package must not be implemented ahead of its predecessor merely because its UI route already exists. Existing source routes are compatibility consumers, not proof that the shared persistence layer is ready.

## 5. Registration, participant, match and result lifecycle

The following lifecycle is mandatory for competition-based participation:

1. A request is received (if that competition uses applications).
2. The request identifies exactly one applicant type: member or team.
3. Eligibility and category are checked against the competition's versioned rules.
4. An authorized decision approves or rejects the request.
5. Approval atomically creates/resolves exactly one canonical competition entrant and records the decision.
6. Schedule/match creation selects only eligible, approved entrants.
7. Each competition match participant references the approved entrant, never the pending request.
8. If the entrant is a team and the sport requires a lineup, selected members reference exact historical team-membership intervals.
9. The sport adapter validates the contest and records domain-specific performance.
10. Result decision and append-only history are committed atomically.
11. Standings/rankings/certificates/public projections consume only approved authoritative results according to publication policy.

Direct team-entry workflows that have no application/review step remain valid. They map to an already-entered canonical team entrant and must not be backfilled as fictional pending applications.

## 6. Existing event/result compatibility boundary

The current live `sports_events` and `sports_results` remain authoritative for their existing semantics until a separately approved migration changes them.

- `sports_events` remains the event identity used by current APIs/publication.
- `sports_results` remains member-to-event individual result data.
- Public results continue to require both result and parent event publication gates.
- Existing report counts and date bases retain their documented meanings.
- Competition result records are a separate domain source. They require an explicit versioned projection into public feeds/reports; do not dual-write to `sports_results`.
- Public feed projection must not duplicate an event card when it has multiple competitions.
- Standalone competition public listing is a separate policy and must not be inferred from event publication.
- Existing cache behavior and privacy-safe output must be regression-tested before consumer cutover.

## 7. Volleyball adapter boundary

After shared identities exist, the volleyball module maps as follows:

| Volleyball behavior | Shared identity / extension |
|---|---|
| Team and team membership | Shared team and temporal membership; volleyball profile/details |
| Competition and team entry | Shared competition and approved team entrant; volleyball format, pool and seed |
| Fixture | Shared match, match participants and schedule; volleyball match detail |
| Match roster | Shared match lineup + exact membership; volleyball jersey/position details |
| Officials | Retain source-specific assignment lifecycle until lossless common adapter approved |
| Sets and score approval | Volleyball scoring extension and transactional decision service |
| Standings/tie-break | Derived volleyball projection from approved match results |

The unledgered volleyball migration must not be applied unchanged. Its dependency on a helper absent from the last inspected live catalog, broad role-based policies, non-temporal membership, and sport-specific master identities are blockers requiring a reviewed forward migration.

## 8. Blocking design decisions before any DDL

These are explicit blockers, not implementation details to guess:

1. **Competition entrant identity:** reconcile exact proposed participant schema with the team-entry model. It must support member OR team without a second entry master table.
2. **Event linkage:** competition event parent is optional; shared match event linkage must preserve event-only, competition-only, both and neither source cases, with a defined consistency rule.
3. **Schedule/match time:** decide whether schedule-backed matches can override venue/time or must inherit the schedule unit.
4. **Match participants:** define format-specific minimum/maximum entrant counts, side/slot uniqueness and participant replacement lifecycle.
5. **Lineup eligibility instant:** define whether membership is evaluated at scheduled start, actual start or a captured eligibility instant.
6. **Historical membership:** define representation of legacy inactive rows lacking a reliable end timestamp/actor.
7. **Officials:** define principal identity, duty catalogue, acceptance requirement, declined/replaced lifecycle and conflict checks.
8. **Assignments:** reconcile current role vocabulary and the missing live helper before any RLS/assignment migration.
9. **Results:** define metric/score adapter versioning and prove lossless volleyball score/audit preservation.
10. **Public projections:** define standalone competition publication, event nesting, cache invalidation and privacy-safe participant output.
11. **Source closure:** complete repository-wide RPC/view/export/job/trigger/policy inventory; current inventory is explicitly bounded.
12. **Recovery:** verify a PostgreSQL 17 restore and rollback/forward-recovery rehearsal before any production cutover.

## 9. Required test gates by dependency layer

- Identity: cross-tenant FK rejection, immutable tenant ownership, duplicate identity rejection.
- Membership: overlapping interval rules, end/rejoin history, no invented historical dates.
- Competition: standalone and event-linked cases; same-tenant event relation; sport mismatch rejection.
- Registration: member/team XOR, idempotent submission, atomic approval and exactly one entrant.
- Schedule: timezone correctness, capacity and concurrent collision prevention.
- Match: event-only/competition-only/both/neither cases, entrant count rules, no pending entrant.
- Lineup: exact team and membership interval, no cross-tenant member, atomic batch, concurrency and lifecycle lock.
- Assignments: exact resource scope, multi-role/person history, denied unassigned access, RLS/API parity.
- Results: domain adapter validation, optimistic concurrency, atomic decision + history, no partial writes.
- Compatibility: existing event/result APIs, public publication gate, feed cache, report metrics and existing volleyball response shapes.
- Recovery: disposable PG17 full replay, catalog diff, backup restore and rollback/forward-repair rehearsal.

## 10. Execution policy and current state

- This document is architecture and sequencing only.
- No SQL migration or live DDL/DML/ACL operation was executed.
- No API, UI, RPC, RLS, feature flag or backfill was changed.
- No test suite, build, lint, migration replay or restore is claimed.
- No merge or deployment was performed.
- PR #37 remains Draft until all design blockers and validation gates are resolved and the owner explicitly authorizes the next class of change.

## 11. Immediate next work

The next design task is **close the exact participant identity contract** by reconciling the proposed `sports_competition_participants` shape with `sports_competition_teams`, member registrations and the new `sports_match_participants` relation. Produce one typed identity model and its tenant-aware key strategy before adding any schema or API implementation.
