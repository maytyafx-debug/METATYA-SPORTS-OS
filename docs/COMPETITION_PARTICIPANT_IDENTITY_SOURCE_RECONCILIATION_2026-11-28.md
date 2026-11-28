# Competition Participant Identity — Source Reconciliation & Canonicalization Decision

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** Superseding design reconciliation; no executable DDL  
**Production changes:** None

## 1. Decision summary

The canonical competition-entry identity is **`sports_competition_participants`**, as already named in `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md` and consumed by the proposed result/schedule model.

Do **not** create a second master relation named `sports_competition_entrants`. The prior `SHARED_COMPETITION_ENTRANT_IDENTITY_CONTRACT` introduced that logical name before reconciling the earlier participant design. This document supersedes that naming/ownership decision.

Canonical ownership:

- `sports_competition_registrations`: request/application identity and review lifecycle; not a participant.
- `sports_competition_participants`: one approved entry identity per competition entry; canonical FK target for schedule, match participants, results, standings and projections.
- `sports_competition_teams`: team-specific entry adapter/detail only, linked one-to-one to a team-type participant after cutover; not a second approval or participant authority.
- `sports_volleyball_competition_teams`: existing source relation in an unledgered, non-live migration; retain as legacy source until a separately approved adapter/cutover.

These are logical/proposed names. The live database catalog previously verified does not contain these competition relations.

## 2. Evidence reconciled

The following active-branch files were read directly:

1. `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md`
2. `docs/COMPETITION_REGISTRATION_PARTICIPANT_MODEL_2026-11-28.md`
3. `docs/COMPETITION_PARTICIPANT_REGISTRATION_RESULT_MODEL_DECISIONS_2026-11-28.md`
4. `docs/SPORTS_SHARED_OPERATIONAL_DATA_MODEL_CONTRACT_2026-11-28.md`
5. `docs/SHARED_COMPETITION_ENTRANT_IDENTITY_CONTRACT_2026-11-28.md`
6. `docs/SHARED_MATCH_PARTICIPANT_AND_TEAM_LINEUP_CONTRACT_2026-11-28.md`
7. `docs/COMPETITION_SOURCE_CONSUMER_INVENTORY_2026-11-28.md`
8. `docs/VOLLEYBALL_SHARED_CORE_ADAPTER_AND_CUTOVER_CONTRACT_2026-11-28.md`
9. `docs/SPORTS_OPERATIONAL_SCHEMA_MIGRATION_SEQUENCE_2026-11-28.md`
10. `supabase/migrations/20261119180000_010_volleyball_operational_module.sql` (source only; unledgered and absent from live catalog)

Evidence establishes:

- The competition engine design already defines registration and approved participant as separate entities.
- The proposed participant has its own UUID, competition/tenant scope, participant code and lifecycle, and a unique registration link.
- The proposed registration has an XOR applicant subject: one existing member or one team, plus category and idempotency data.
- The shared operational model separately proposed `sports_competition_teams` with its own ID and lifecycle. That proposal conflicts with the single approved participant identity unless it becomes a detail/adapter.
- The volleyball source relation is a direct team-entry workflow with unique competition/team, `registered/withdrawn` status and pool/seed attributes; it is not a pending application workflow.
- The unledgered volleyball migration and its tables are not live. Do not infer deployed registration or participant tables from source documents.
- The public sports-inquiry endpoint is general inquiry intake, not competition registration.
- The bounded source inventory found no implemented shared registration route/table in the reviewed branch surfaces. Full repository-wide RPC/view/job inventory remains a pre-DDL gate.

## 3. Canonical relational contract

### 3.1 Registration request

`sports_competition_registrations` remains the request record:

- `id, tenant_id, competition_id`
- optional `category_id`
- exactly one applicant subject: `member_id XOR team_id`
- `status`: pending / approved / rejected / withdrawn (plus only explicitly approved future states)
- submitter, idempotency key, submitted timestamp
- reviewer, decision timestamp and bounded decision reason

It is never used as a match participant or result identity. Client-side status changes cannot approve a request.

### 3.2 Canonical approved participant

`sports_competition_participants` is the only competition-entry identity.

It owns:

- stable `id` and `tenant_id`;
- `competition_id`;
- approved subject resolution through its registration, which must contain exactly one member/team subject;
- category/ruleset snapshot references;
- participant code and participation/check-in lifecycle;
- approval/provenance metadata.

For ordinary self-service registration, approval creates exactly one participant in the same trusted transaction as the registration transition. `UNIQUE(registration_id)`, tenant/competition-aware composite FKs, and a database-enforced subject XOR prevent duplicate or mismatched identities.

The participant identity is immutable after approval except through an audited correction/replacement workflow. Withdrawal/disqualification changes lifecycle; it does not delete identity or history.

### 3.3 Team entry compatibility relation

The proposed `sports_competition_teams` must not remain an independent participant master.

After shared-core cutover, it may be retained only as a one-to-one team detail/adapter with:

- `entrant/participant_id` as its unique FK to `sports_competition_participants(id, tenant_id)`;
- a validated team subject that matches the team's registration subject;
- team-only attributes such as pool, seed or team-entry display metadata;
- no independently writable approval state, competition identity or competing lifecycle.

Prefer the explicit column name `participant_id` to align with existing `sports_competition_records.participant_id` and `sports_competition_schedule_entries.participant_id` proposals.

The old proposed `sports_competition_teams.id` must not be treated as the canonical identity consumed by matches/results after cutover. Compatibility API IDs can be translated by the adapter, but no dual-write is permitted.

### 3.4 Legacy direct team-entry provenance

The volleyball source has direct team entries and no generic application approval history. Migration must preserve that fact:

- Do not fabricate pending applications, applicant actions, reviewer IDs, approval timestamps or reasons.
- Do not manufacture false audit events to make legacy rows appear to have passed the new review workflow.
- Before DDL/backfill, decide a provenance representation for a migrated direct entry (for example, a nullable registration reference plus an explicit `entry_origin` / migration provenance record on the participant). It must be impossible to confuse a migrated legacy entry with a self-service approved registration.
- If the participant table retains a mandatory registration FK, the team-entry cutover is blocked until a lossless, non-fabricated representation is designed. Do not create synthetic registrations merely to satisfy a NOT NULL constraint.
- Preserve source IDs and tenant scope in a deterministic mapping ledger; never map by team display name.

This is a required schema decision, not permission to execute a backfill.

## 4. Match, schedule, results and standings references

All competition consumers reference the same participant ID:

| Consumer | Required reference |
|---|---|
| Registration review | `registration_id` |
| Approved individual/team entry | `sports_competition_participants.id` |
| Team-only metadata | unique `participant_id` adapter FK |
| Schedule entry | `participant_id` |
| Competition match participant | `competition_participant_id` (or one consistently renamed `participant_id`) |
| Competition result record | `participant_id` |
| Standings and ranking projection | `participant_id` |
| Public competition projection | approved participant projection with explicit publication/privacy gate |

For a competition-linked match, each match-participant row must reference an approved participant from the exact same competition and tenant. It must not reference a registration request, a team-detail row, a free-text label, or a direct member/team ID.

A non-competition friendly match may use a separate explicitly typed direct subject path, but that path cannot feed competition standings/results.

Team lineup is a separate match-specific selection. It references the exact team-type match participant plus the exact historical team-membership row valid at the match time. It does not create another competition participant and does not mutate team membership.

## 5. Uniqueness and cardinality are still policy-gated

Do not apply a universal unique constraint on only (tenant, competition, member/team) until the product decides:

- multiple categories/divisions per member/team;
- simultaneous individual and team entries;
- multiple squads/rosters for one team in a competition;
- re-entry after withdrawal and whether it creates a new participant ID;
- whether participant identity is per competition, category, or separately sanctioned event.

The stable identity remains one participant row per approved entry. The business key and active-entry uniqueness scope must include the approved category/division/squad dimensions where applicable. Each request has its own idempotency key; idempotency is not a replacement for duplicate-entry policy.

## 6. Cutover sequence and hard gates

1. Keep live `sports_events` and `sports_results` unchanged; they are separate existing contracts.
2. Confirm the complete live migration ledger and exact catalog baseline immediately before any future DDL.
3. Complete repository-wide inventory of registration APIs, SQL RPCs, triggers, views, exports, jobs, UI and public projections.
4. Resolve legacy direct-team provenance without fabricated registration history.
5. Finalize participant category/division/squad uniqueness and re-entry policy.
6. Revise the shared operational model so `sports_competition_teams` is a one-to-one participant detail/adapter, not an independent entry identity.
7. Align match participant field naming and all consumers to the canonical participant FK.
8. Define deterministic legacy ID mapping, row-count reconciliation, quarantine and rollback/forward-recovery plan.
9. Replay additive migrations against a disposable PostgreSQL 17 restore; run positive/negative tenant, RLS, concurrency, privacy and API regression tests.
10. Obtain explicit separate approval before any production DDL, backfill, ACL change, merge or deployment.

No historical migration is edited or represented as applied. No dual-write is permitted at any stage.

## 7. Explicit supersession

This reconciliation supersedes the following conflicting proposals:

- In `SHARED_COMPETITION_ENTRANT_IDENTITY_CONTRACT_2026-11-28.md`, the proposed new master table name `sports_competition_entrants` is rejected in favor of the already-defined `sports_competition_participants`.
- In `SHARED_MATCH_PARTICIPANT_AND_TEAM_LINEUP_CONTRACT_2026-11-28.md`, `competition_entrant_id` must be aligned to the canonical participant identity (prefer `competition_participant_id`).
- In `SPORTS_SHARED_OPERATIONAL_DATA_MODEL_CONTRACT_2026-11-28.md`, `sports_competition_teams` is not an independent canonical entrant; it is eligible only as a one-to-one team-specific detail/adapter after cutover.
- The earlier participant DDL proposal's mandatory registration FK is not sufficient by itself to migrate legacy direct team entries without fabricating history; provenance design is a blocking requirement.

## 8. Execution boundary

This is a source-backed design reconciliation only. It creates no database object, migration, API, RPC, UI, backfill, feature flag or production write. No test suite, TypeScript, lint, build, migration replay, browser runtime, merge or deployment is claimed or authorized.
