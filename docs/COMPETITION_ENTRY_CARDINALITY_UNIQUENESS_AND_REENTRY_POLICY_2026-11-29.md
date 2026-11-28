# Competition Entry Cardinality, Uniqueness & Re-entry Policy Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** policy-neutral schema contract with explicitly provisional MVP defaults  
**Execution:** documentation only; no DDL/API/runtime changes

## 1. Purpose and governing identity

This contract resolves the remaining cardinality questions around competition registrations and the canonical `sports_competition_participants` identity.

It must be read with:
- `COMPETITION_PARTICIPANT_IDENTITY_SOURCE_RECONCILIATION_2026-11-28.md`
- `COMPETITION_PARTICIPANT_REGISTRATION_RESULT_MODEL_DECISIONS_2026-11-28.md`
- `architecture/COMPETITION_ENGINE_DDL_DESIGN.md`

Invariant: one approved registration creates at most one canonical participant. Multiple valid entries by the same person/team are represented by multiple registrations and participant identities, not by overloading one participant row.

## 2. Entry identity dimensions

The business identity of an entry is not simply (tenant, competition, member/team). It is composed of:

1. tenant;
2. competition;
3. exactly one subject type and subject ID (member OR team);
4. category/division, when the competition uses categories;
5. a separately governed squad/roster slot, only when the sport/competition explicitly supports multiple entries for one team;
6. an entry attempt/lifecycle generation when re-entry is permitted.

Category is competition-scoped. A category from another competition or tenant is invalid. Category/ruleset version used at approval is historical evidence and must not be silently replaced by later edits.

## 3. Recommended MVP policy defaults (not yet business-approved)

The following defaults are recommended to keep the first release predictable. They are product policy proposals, not claims about existing live behavior:

| Question | Recommended MVP default | Extension path |
|---|---|---|
| Same subject in multiple categories | Allowed only through separate registrations, if each category's eligibility permits | Competition/category policy |
| Same subject in individual and team entry | Allowed; they are different subject types/entry contexts | Sport adapter may prohibit it |
| Duplicate active entry in same category | Reject a second active entry for same subject and category | Explicit competition override only |
| Re-entry after withdrawal | New registration and new participant ID; preserve old history | Competition policy may disallow re-entry |
| Re-entry after rejection | New registration with a new idempotency key | Competition policy may cap attempts |
| Multiple squads for one team | Not supported in MVP unless explicitly configured | Add a stable team-entry slot/squad identity |
| Category change after approval | Audited transition; no silent overwrite | Ruleset-specific correction workflow |
| Participant code reuse | Never reuse a code within the same competition | None |

These defaults must be confirmed by the product owner before executable constraints or UI validation are finalized. Until confirmation, schema work must not hard-code a broader restriction.

## 4. Registration and participant cardinality

### 4.1 Registration

A registration is one request for one intended entry:
- one competition;
- exactly one member or team subject (XOR);
- zero or one requested category, where zero is allowed only if the competition configuration permits uncategorized entry;
- one idempotency key scoped to tenant and competition;
- one immutable submission/decision history.

A request for two categories is two registrations. One approval cannot fan out into multiple participant records.

### 4.2 Participant

A participant is the canonical approved entry:
- exactly one source registration for normal self-service/staff-mediated registration;
- exactly one competition and tenant matching that registration;
- the category and ruleset snapshot approved for that entry;
- one stable participant ID and non-reusable competition-scoped participant code;
- lifecycle transitions retained as audit history.

Legacy direct-entry migration is the separately governed exception: no synthetic registration or fabricated approval history. It requires explicit provenance as described in the source-reconciliation contract.

### 4.3 Team detail

A team-specific detail relation remains one-to-one with a team-type participant. It cannot independently create a second entry, approval state, or lifecycle.

If multiple squads are later enabled, introduce a first-class, tenant-scoped team-entry slot/squad identity and attach it to the participant detail. Do not identify squads by free-text labels, roster names, or mutable display fields.

## 5. Constraint design principles (DDL deferred)

The final schema should enforce, at minimum:

- subject XOR on each registration;
- tenant-aware composite foreign keys for subject, competition, category and participant;
- one participant per registration;
- one participant code per competition;
- one team-detail row per team-type participant;
- no duplicate active entry for the finalized business key;
- valid lifecycle transitions and immutable approval provenance;
- category ownership by the same competition and tenant.

The active-entry business key must be derived from confirmed policy. Under the recommended MVP default it is conceptually:

`(tenant_id, competition_id, subject_type, subject_id, category_id)`

This is a conceptual key, not executable SQL. Null-category behavior must be explicit; ordinary UNIQUE semantics around NULL must not accidentally permit duplicates. If squad slots or re-entry generations are enabled, the key must include their stable identifiers and the intended lifecycle scope.

Do not use a blanket unique constraint on (tenant_id, competition_id, member_id) or (tenant_id, competition_id, team_id): either would incorrectly prevent multiple categories and valid individual/team contexts.

## 6. Withdrawal, rejection and re-entry

- Rejection does not create a participant.
- Withdrawal after approval changes participant lifecycle and preserves result/audit history.
- A permitted re-application is a new registration with a new idempotency key.
- A new approval creates a new participant ID; the old participant remains historical.
- Whether a withdrawn subject may re-enter the same category, and any waiting period or attempt cap, belongs to the competition policy.
- Disqualification is not equivalent to withdrawal and must remain separately auditable.
- Idempotency protects retry safety for one submission; it does not decide whether two distinct submissions are business duplicates.

## 7. Team roster timing

Team registration and match lineup are different lifecycles. The generic core must not assume that every current team member is automatically eligible or selected.

The sport adapter must define:
- eligibility roster snapshot time (registration, roster lock, or both);
- minimum/maximum roster size;
- whether roster changes are allowed after lock;
- which historical team-membership intervals qualify;
- match-specific lineup selection and deadline;
- member-level consent/privacy rules where applicable.

Every snapshot must preserve source membership IDs and effective timestamps. A lineup references the team participant in that match and the exact historical membership row; it does not create another competition participant.

## 8. Required tests before any implementation approval

1. Same member, two permitted categories: two distinct registrations and participants.
2. Same member, duplicate active registration in the same category: rejected under confirmed policy.
3. Same member, individual and team contexts: evaluated independently.
4. Same team, multiple categories: allowed only when configured and eligible.
5. Same team, multiple squads: rejected in MVP; accepted only with stable squad identity when enabled.
6. Rejected request retried with same idempotency key: one request only.
7. New request after rejection: new history row; no participant until approval.
8. Withdrawal followed by permitted re-entry: new participant ID; old record preserved.
9. Concurrent duplicate submissions: database-level serialization/constraint prevents two active entries.
10. Null category and category-scoped uniqueness: no NULL loophole.
11. Cross-tenant subject/category references: rejected.
12. Team roster changes after registration: historical snapshot and match lineup remain explainable.
13. Legacy migrated team entry: provenance retained without synthetic registration or approval.
14. Participant code collision: rejected within competition.

## 9. Decisions still requiring product-owner confirmation

Before executable DDL:
- approve or change the recommended MVP defaults in section 3;
- decide whether uncategorized competitions are supported;
- decide if team multiple-squad entries are in first release;
- define re-entry after withdrawal and rejection;
- define roster snapshot and lock timing per sport;
- define whether competition policy may override default duplicate-entry behavior and who is authorized to do so.

## 10. Execution boundary

This document does not create or alter database objects, migrations, APIs, RPCs, UI, ACLs, data, tests or deployments. No live database write, merge or deployment is authorized. The live `sports_events` and `sports_results` contracts remain unchanged.
