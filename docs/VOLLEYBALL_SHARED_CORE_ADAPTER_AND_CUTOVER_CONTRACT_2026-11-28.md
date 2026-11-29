# Volleyball → Shared Sports Core Adapter & Cutover Contract

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** Source-backed logical adapter and migration plan only  
**Production writes:** None

## 1. Purpose and guardrails

This contract defines how the proposed volleyball-specific model can map to the shared Sports OS operational core without creating two independent sources of truth.

Evidence reviewed directly from the active branch:

- `docs/SPORTS_SHARED_OPERATIONAL_DATA_MODEL_CONTRACT_2026-11-28.md`
- `docs/TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md`
- `docs/COMPETITION_SOURCE_CONSUMER_INVENTORY_2026-11-28.md`
- `docs/COMPETITION_PARTICIPANT_REGISTRATION_RESULT_MODEL_DECISIONS_2026-11-28.md`
- `supabase/migrations/20261119180000_010_volleyball_operational_module.sql`
- volleyball team, team-member, competition-team and match-roster API route sources.

The volleyball migration is unledgered and its tables were absent from the previously inspected live catalog. The mappings below are therefore source-to-target design, not a statement that production data currently exists in those tables.

Non-negotiable rules:

1. Shared core owns canonical tenant-scoped identities and common lifecycle.
2. Volleyball extension tables own only discipline-specific attributes and rules.
3. One concept has one authoritative write store at any given rollout stage.
4. No application-level dual-write to old and new master tables.
5. Existing volleyball API/UI contracts remain compatible during a controlled cutover.
6. No historical migration is edited to imply it was applied; all future schema work is additive and forward-only.
7. No production migration, backfill, merge, deployment or test execution is authorized here.

## 2. Canonical identity map

| Current volleyball source relation | Shared canonical relation | Volleyball extension / retained details | Decision |
|---|---|---|---|
| `sports_volleyball_teams` | `sports_teams` | `sports_volleyball_team_profiles` (proposed) | Shared team owns identity, tenant, name, sport code and lifecycle. Volleyball profile owns gender, age group, category, season, home venue. |
| `sports_volleyball_team_members` | `sports_team_members` | `sports_volleyball_team_member_details` (proposed) | Shared membership owns historical membership intervals. Extension owns jersey number, position and captain flag for that interval. |
| `sports_volleyball_competitions` | `sports_competitions` | `sports_volleyball_competition_rules` (proposed) | Shared competition owns identity, tenant, sport code, common lifecycle and optional event link. Extension owns format, season, points policy and volleyball description/config. |
| `sports_volleyball_competition_teams` | `sports_competition_teams` | `sports_volleyball_competition_team_details` (proposed) | Shared team-entry identity/status and decision lifecycle. Extension owns pool code and seed. Existing source has registered/withdrawn only; do not fabricate an approval history. |
| `sports_volleyball_matches` | `sports_matches` | `sports_volleyball_match_details` (proposed) | Shared match owns tenant, competition, event association, teams, schedule and common lifecycle. Extension owns stage, round, pool, match number, venue, best-of, volleyball result status and notes. |
| `sports_volleyball_match_rosters` | Shared match roster / match participant relation (not yet defined) | Volleyball roster details | Do not force this into team membership. A match roster is a time-bounded selection from the active team membership for one match. Shared core needs a generic match-entry/roster identity before migration. |
| `sports_volleyball_match_officials` | No shared target yet | Keep source-specific until official adapter decision | Preserve duty and assignment lifecycle exactly; do not collapse into generic role strings. |
| `sports_volleyball_match_sets` | No generic result target | Keep as volleyball score detail | Set-level scoring remains volleyball-owned and references canonical shared match identity. |
| `sports_volleyball_result_audit` | Shared audit envelope only if compatible | Keep volleyball result decision payload | Preserve action vocabulary and before/after score details; do not merge into generic audit without a lossless schema. |

Names ending in `_profiles`, `_details`, or generic match-roster relation are target design names, not existing tables or approved migration identifiers.

## 3. Identity and relationship requirements

### 3.1 Team and team profile

- `sports_teams` is the only canonical team identity after cutover.
- `sport_code` must identify the volleyball discipline using the canonical sport catalogue/code; it must not be inferred from the display name.
- The volleyball profile references `(team_id, tenant_id)` with a composite FK and has at most one current profile per team.
- Team profile values remain `gender`, `age_group`, `category`, `season`, and `home_venue`; no scoring or lineup attributes enter the generic team table.
- A team's name is not a stable cross-table key. Never map records by name alone.

### 3.2 Historical membership versus volleyball attributes

The source volleyball membership table has a unique `(team_id, member_id)`, only `active/inactive` status, and no end timestamp/actor. The shared model requires historical rows with active/ended/revoked lifecycle.

Target behavior:

- One canonical `sports_team_members` row represents one membership interval.
- Ending and rejoining creates a new membership row; prior intervals remain queryable.
- Volleyball details reference the exact membership row, not only `team_id + member_id`, so jersey/position/captain history does not leak across later re-joins.
- If the source has only one current row, migration may preserve current attributes and current active/inactive status, but must not invent exact historical end dates or actors.
- For inactive source rows without reliable end metadata, preserve an explicit legacy/unknown transition marker or a documented conservative timestamp policy; do not pretend `created_at` is the actual end date.
- Whether multiple concurrent active memberships of the same member across teams are allowed remains a sport/tenant policy decision.

### 3.3 Competition identity and event association

- `sports_competitions` is the only canonical competition identity after cutover.
- The shared competition may reference zero or one `sports_events` parent; an event may contain zero or many competitions.
- Volleyball source competitions currently have no `event_id`. Their event association must remain null until an authorized, evidence-backed mapping is supplied. Do not infer it from season, date, name or match rows.
- A volleyball match may have a nullable event and nullable competition association independently in the source model. Preserve both fields.
- If a match references both, enforce that its event equals the competition's parent event when the competition has a parent. If the competition has no parent, whether an event-specific match may be attached must be an explicit business rule.
- Standalone competitions remain valid; public listing and event-card projection are separate policy decisions.

### 3.4 Team entry and registration semantics

The existing volleyball competition-team relation is a direct team-entry workflow:

- unique competition/team pair;
- status `registered/withdrawn`;
- pool code and seed;
- registration timestamp.

It is not equivalent to the proposed public/self-service registration request lifecycle (`pending/approved/rejected`). For migration:

- Preserve existing rows as already-entered team entries, with source status mapped to shared status.
- Do not create fabricated pending applications or approval actors/timestamps.
- Use a separate registration-request workflow only if the product explicitly introduces applications and review.
- Team entries and individual member registrations remain distinct participant types.
- Match validation must use the canonical active team-entry identity for that competition.

### 3.5 Match and roster

- `sports_matches` becomes the canonical match identity, with tenant-aware references to home/away teams and optional competition.
- Add or define an optional `event_id` on the shared match identity (or a normalized match-event association) to preserve the source's independent nullable event reference. The existing shared contract currently does not include this field, so this is a required contract revision before DDL.
- Preserve `stage_name`, `round_number`, `pool_code`, `match_number`, `venue`, `best_of`, and volleyball result lifecycle in a volleyball match extension.
- The shared match roster relation is a missing dependency. It must support tenant-safe match/team/member references and prove that the selected team belongs to that match and the selected member has a valid team-membership interval.
- Roster rows are match-specific selections; they must not create or mutate team membership.
- Batch roster writes must remain atomic and preserve the current upsert semantics only after idempotency and update authorization are specified.

## 4. Volleyball result and official boundaries

### 4.1 Scores

- `sports_volleyball_match_sets` remains the authoritative volleyball score detail, keyed to the canonical shared match.
- Keep the current set-number, score range, best-of, completion and volleyball-specific validation rules in a volleyball domain function/adapter.
- Score submission must remain atomic with audit and match/result status transition.
- Approval/rejection remains a separate authorized decision from score submission.
- The generic `sports_competition_records` model must not replace set rows or flatten them into one scalar score.
- Standings points and tie-break calculations remain volleyball-specific projections derived from approved match results; do not duplicate independently editable standings values.

### 4.2 Officials

Current duties: `first_referee`, `second_referee`, `scorer`, `line_judge`. Current states: `assigned`, `accepted`, `declined`, `replaced`.

- Retain these exact values through the adapter.
- A generic `sports_competition_assignments` row is not a match-official assignment.
- Do not authorize a referee or scorer based solely on tenant role.
- Decide whether `accepted` is required for match operations and how replacement history is retained.
- A future shared match-official identity requires a separately approved common duty catalogue and lifecycle mapping; until then keep the source-specific relation authoritative.

### 4.3 Audit

- Preserve the score audit actions: `score_submitted`, `score_approved`, `score_rejected`, `score_corrected`.
- Preserve actor, timestamp, prior/new score payload and bounded reason.
- If moved to a common audit store, the adapter must prove a lossless mapping and append-only permissions. Otherwise keep volleyball score audit as the domain record.

## 5. API compatibility adapter

The following routes currently address volleyball-specific table names. Their external request/response shapes should remain stable during the first cutover:

| Route | Compatibility behavior after shared-core cutover |
|---|---|
| `GET/POST /api/sports/volleyball/teams` | Read/write canonical team + volleyball profile within one trusted transaction; response continues to expose current volleyball team fields. |
| `GET/POST /api/sports/volleyball/teams/[teamId]/members` | Resolve canonical team membership + volleyball membership details; return current `players` shape. POST must create membership and details atomically. |
| `GET/POST /api/sports/volleyball/competitions/[competitionId]/teams` | Resolve canonical competition team entries + volleyball pool/seed details; retain current `teams` response shape. |
| `GET/POST /api/sports/volleyball/matches/[matchId]/rosters` | Resolve canonical match roster + volleyball details; validate match-team and active membership constraints transactionally; retain current `players` response shape. |

No API route should query both old and new master stores and merge rows ad hoc. During the transition, one compatibility repository/service selects the active authority via a server-side rollout flag. The flag must not be user-controlled.

### Authorization is a separate mandatory gate

The reviewed routes currently use role-based checks such as `canReadVolleyballOperations`, explicit tenant-role arrays, or broad capability checks. The adapter does not make those checks safe by itself.

Before enabling writes on shared identities:

- use the assignment-scoped authorization contract;
- verify exact tenant membership, resource assignment and action capability;
- scope listing queries in the database;
- use the same allow/deny rules in API and RLS;
- fail closed if the authorization helper or assignment source is missing;
- preserve owner/admin tenant-bound management and audit.

No role-only fallback may remain as an implicit compatibility path.

## 6. Safe staged cutover

### Stage 0 — Contract and dependency closure

- Finalize shared match `event_id` behavior.
- Define shared match roster/entry identity.
- Finalize team membership unknown-history treatment.
- Finalize team-entry versus application semantics.
- Finalize official lifecycle/acceptance policy.
- Reconcile live role/helper/RLS dependencies and exact migration ledger.
- Inventory every API/UI/RPC/view/export/job consumer.

**Exit:** reviewed logical model and dependency graph; no DDL yet.

### Stage 1 — Additive shared schema in disposable PostgreSQL 17

- Add shared team, historical membership, competition, team-entry and match relations.
- Add volleyball profile/detail/score/official/roster extension relations with composite tenant-aware FKs.
- Add explicit sport-specific constraints and transactional functions.
- Add RLS, grants and assignment helpers only after live role/helper contract is reconciled.
- Do not drop or rename any source table.

**Exit:** full migration replay succeeds on disposable PG17; catalog diff reviewed; positive/negative tenant tests pass.

### Stage 2 — Deterministic mapping and rehearsal

- Define stable mapping by source primary key plus tenant, not by name.
- Create a mapping ledger from legacy IDs to canonical IDs where UUID identity cannot be preserved.
- If target IDs can safely preserve source UUIDs, prove collisions and FK compatibility before choosing that path.
- Rehearse source-to-target row counts, null distributions, status mappings, relationship checks and score/audit checksums.
- Quarantine unmappable rows; do not silently discard or guess.
- No production backfill until separate explicit authorization.

**Exit:** zero unexplained row loss; all exceptions listed and owner-approved; rollback plan tested.

### Stage 3 — Read compatibility switch

- Keep one write authority (source until the switch; shared core after the switch).
- Introduce a server-controlled read adapter and compare shadow reads without exposing merged duplicates.
- Compare counts and stable IDs for teams, memberships, competitions, entries, matches, rosters, officials and score sets.
- Do not dual-write. Shadow comparison is read-only.
- Switch one resource family at a time, with a reversible flag and monitoring.

**Exit:** parity evidence and approved cutover window.

### Stage 4 — Write switch and stabilization

- Route writes through one transactional service per resource family.
- Preserve existing API response schemas and UI behavior.
- Apply assignment-scoped authorization and RLS parity.
- Monitor conflict/error rates, row-count parity, latency, cache behavior and audit completeness.
- Rollback switches reads/writes to the prior authoritative store only if no incompatible writes have occurred; otherwise use a reconciled forward repair plan, never destructive overwrite.

**Exit:** agreed stabilization period, no unresolved integrity/security regressions, explicit owner sign-off.

### Stage 5 — Deprecation

- Make legacy tables read-only after all consumers are moved and verified.
- Retain them for the approved audit/retention window.
- Drop legacy structures only in a separate migration after backup/restore validation, consumer inventory, retention approval and explicit production authorization.

## 7. Required test matrix

| Area | Required positive case | Required negative case |
|---|---|---|
| Team identity | Volleyball profile resolves one shared team | Cross-tenant profile FK rejected |
| Membership | Active membership exposes volleyball details | Ended/revoked membership cannot enter a new roster |
| History | Rejoin creates a new interval | Old interval is not overwritten |
| Competition | Standalone competition resolves | Cross-tenant event/competition link rejected |
| Team entry | Registered team appears in competition | Withdrawn team cannot be scheduled |
| Match | Match resolves both teams and optional event/competition | Same team on both sides rejected |
| Event consistency | Event-only and competition-only source match preserved | Inconsistent event/competition parent link rejected |
| Roster | Active member of match team can be selected | Member from another team or tenant rejected |
| Scores | Valid set batch commits atomically with audit | Invalid set or incomplete match leaves no partial writes |
| Approval | Authorized reviewer approves submitted result | Unassigned or unauthorized user cannot approve |
| Officials | Accepted official sees assigned match only | Declined/replaced official or another-match official denied |
| Authorization | API and direct authenticated DB agree | Missing helper/assignment source fails closed |
| Compatibility | Legacy response JSON remains stable | No duplicate rows from old/new read merge |

Include concurrency tests for duplicate team entry, membership intervals, jersey uniqueness, roster upsert, score submission and result approval.

## 8. Decisions still required

1. Shared match `event_id`: nullable column versus a normalized match-event relation.
2. Whether a match with both event and competition can be attached when the competition has no parent event.
3. Exact shared match roster identity and whether team-entry membership must be referenced directly.
4. How source inactive team-membership rows with no end actor/time are represented without fabricated history.
5. Whether volleyball team names are unique per tenant/season/category.
6. Whether the current source team-entry workflow should gain a pending/review lifecycle or remain direct registration.
7. Whether official acceptance is required before an official may act.
8. Whether the current source UUIDs can be preserved as canonical IDs without collision or tenant conflicts.
9. Retention period and deprecation window for legacy source tables.
10. Exact feature-flag ownership, monitoring thresholds and rollback trigger thresholds.

## 9. Current outcome

This is a source-backed adapter and staged cutover design only. It creates no tables, migrations, API changes, UI changes, feature flags, backfills or production writes. No tests, build, migration replay, merge or deployment are claimed or authorized.
