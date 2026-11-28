# Competition Participant Lifecycle, Corrections & Immutable History Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** logical contract; implementation gates remain open  
**Execution:** documentation only

## 1. Scope and canonical ownership

This contract defines lifecycle and audit semantics for the canonical `sports_competition_participants` relation. It is subordinate to:

- `COMPETITION_PARTICIPANT_IDENTITY_SOURCE_RECONCILIATION_2026-11-28.md`
- `COMPETITION_ENTRY_CARDINALITY_UNIQUENESS_AND_REENTRY_POLICY_2026-11-29.md`
- `COMPETITION_PARTICIPANT_REGISTRATION_RESULT_MODEL_DECISIONS_2026-11-28.md`
- `architecture/COMPETITION_ENGINE_DDL_DESIGN.md`

The participant row is the stable identity of one approved entry. Registration review, participant lifecycle, check-in, match participation, result approval and publication are distinct state machines. They must not be collapsed into one mutable `status` field.

## 2. Separate lifecycle dimensions

### 2.1 Registration request

Registration describes the request and its review outcome:
- `pending`
- `approved`
- `rejected`
- `withdrawn`

Only an authorized server-side decision can approve or reject. Approval creates exactly one participant atomically. Rejection creates none. Withdrawal before approval leaves no participant.

A later permitted application is a new registration with a new idempotency key. Historical request and decision rows are never overwritten to simulate a fresh attempt.

### 2.2 Participant participation lifecycle

The proposed canonical participant status vocabulary remains:
- `confirmed`: approved and eligible, subject to category and competition rules;
- `withdrawn`: participation voluntarily ended or formally withdrawn;
- `disqualified`: formally removed under a documented decision;
- `completed`: participation lifecycle closed after competition completion.

These statuses are mutually exclusive current states. They are not interchangeable:
- withdrawal is not rejection;
- disqualification is not withdrawal;
- completion is not deletion or archival;
- a correction to a mistaken status is not an ordinary transition.

### 2.3 Check-in lifecycle

Check-in is independent:
- `pending`
- `checked_in`
- `no_show`

A no-show must not silently change the participant to withdrawn or disqualified. If competition policy requires a later participation-status change, it must be a separate authorized transition with its own reason and audit event.

### 2.4 Match-participant lifecycle

A match participant has its own contest-level state (for example `confirmed`, `withdrawn`, `disqualified`, `did_not_start`). It cannot rewrite the competition participant's global state automatically. A match-level withdrawal affects only that contest unless an explicit competition-level decision is separately approved.

### 2.5 Result lifecycle

Result submission, approval, correction and invalidation remain governed by the competition-result record and its dedicated append-only result history. Participant history must not replace or duplicate result history. Participant status changes do not silently edit, erase or reclassify certified results.

## 3. Allowed participant transitions

The following is the recommended transition contract; final disqualification authority and reinstatement policy must be configured per competition and approved before DDL.

| Current state | Requested state | Rule |
|---|---|---|
| confirmed | withdrawn | Allowed by authorized participant/representative or reviewer according to policy |
| confirmed | disqualified | Authorized disciplinary decision with reason and evidence reference where policy requires |
| confirmed | completed | Competition closure command after required completion checks |
| withdrawn | confirmed | Not an ordinary transition; use an audited reinstatement/correction command only if policy permits |
| disqualified | confirmed | Prohibited by default; only a formally authorized appeal/reversal command with explicit authority and evidence |
| completed | any active state | Prohibited; correction requires a separately authorized lifecycle-reopen procedure |
| withdrawn | disqualified | Not an ordinary status overwrite; record a separate adjudication with preserved prior state and explicit policy basis |
| disqualified | withdrawn | Not an ordinary downgrade; requires formal appeal/reversal or correction workflow |

Rejected transitions must fail closed and must not partially update registration, participant, match, result or audit state.

## 4. Immutable participant identity versus correctable attributes

Identity fields are immutable after approval:
- participant ID;
- tenant ID and competition ID;
- source registration/provenance reference;
- subject type and subject ID (member OR team);
- original approval provenance.

A category/ruleset correction, participant display metadata correction, or subject correction is not a silent UPDATE. It requires:
1. an authorized correction command;
2. a bounded reason and evidence/reference where policy requires;
3. validation against competition/category eligibility and tenant ownership;
4. an append-only history event recording before/after values;
5. concurrency protection against stale edits;
6. impact analysis for schedule entries, match participants, results, standings and public projections;
7. atomic persistence of the corrected state and its history.

If the correction changes the underlying person/team subject, prefer a controlled supersession/replacement participant identity with explicit links rather than mutating the original subject. Existing results and historical matches continue to point to the original participant unless a separately governed correction mapping is approved. Never transfer results by changing a foreign key silently.

## 5. Append-only history contract

The proposed logical history relation is `sports_competition_participant_history`. It is a history stream, not a second participant master.

Each event should capture:
- immutable history event ID;
- tenant and competition IDs;
- participant ID;
- event type and transition (from-state → to-state);
- actor principal and actor role/context;
- server-generated timestamp;
- bounded reason code and optional bounded explanatory note;
- command/request correlation ID and idempotency key where applicable;
- source/provenance classification (ordinary command, formal correction, appeal reversal, legacy migration);
- minimal before/after changed-field snapshot, excluding secrets and unnecessary personal data;
- evidence/document reference only where authorized and stored under the appropriate private access policy.

History must be append-only for ordinary application roles. No API should expose arbitrary history update/delete. Privileged maintenance must be exceptional, separately authorized, and independently audited; it must not become a routine correction mechanism.

Do not store national identifiers, birth dates, private contact details, encrypted private envelopes, credentials or full sensitive profile snapshots in history. Record stable references and minimal changed fields only.

## 6. Atomic command semantics

Every state-changing command must:
1. authenticate the actor;
2. resolve the active tenant from trusted session context, not client-supplied authority;
3. authorize the exact participant, competition and transition;
4. lock or version-check the current participant row to prevent concurrent conflicting transitions;
5. validate current competition, category, match and result constraints;
6. write the participant state and exactly one corresponding history event in the same database transaction;
7. return the committed state only after transaction success.

A retry with the same command idempotency key must not append duplicate transitions. A stale version must fail with a conflict response and require a fresh read. A failed history insert must roll back the state change; a failed state change must not leave an orphan history event.

The command must never trust client-provided actor ID, decision timestamp, tenant ID, prior status or before-image.

## 7. Cross-domain effects and invariants

- Withdrawal/disqualification prevents adding the participant to future matches under competition policy; existing match history remains.
- Existing match participation is not silently deleted. If a future match lineup must change, use a separate match-participant/lineup transition with its own audit.
- Completed/certified results remain linked to the same participant and are not erased by withdrawal/disqualification.
- A participant cannot be marked completed while required result/administrative checks are unresolved, unless the competition explicitly permits incomplete outcomes.
- Public projections must be recomputed from approved, publishable source state; private history is never exposed as a public feed.
- A participant lifecycle change does not itself authorize publication or reveal private identity.
- Certificates and honors must reference approved result state and retain their own issue/revoke history.

## 8. Legacy migration provenance

Legacy direct team entries must be represented as migrated-origin participants only through a separately approved, deterministic mapping. Do not invent registration decisions, reviewers, approval timestamps or reasons. Preserve source IDs, tenant IDs, original status and available timestamps as source facts, with unknown values remaining unknown.

The migration event must be explicitly labeled as migration provenance, identify the migration batch and source relation/row, and must not masquerade as a human approval. Reconciliation must prove source-to-target row counts and mappings before cutover. This contract does not authorize a backfill.

## 9. Required tests before implementation

1. Each allowed transition succeeds only for authorized roles and policy.
2. Every prohibited transition fails without partial state change.
3. Concurrent conflicting transitions serialize; only one valid transition commits.
4. Participant state and history event commit or roll back together.
5. Same idempotency key cannot duplicate a transition/history event.
6. Stale version produces a conflict, not last-write-wins.
7. Ordinary application roles cannot update/delete history.
8. Cross-tenant participant, competition, actor and evidence references fail closed.
9. Withdrawal/disqualification blocks future match entry but preserves prior match and result records.
10. Match-level withdrawal does not mutate competition-level participant state.
11. Check-in no-show does not implicitly withdraw/disqualify the participant.
12. Category correction preserves prior category/ruleset snapshot and records impact.
13. Subject correction uses supersession/replacement and never silently transfers results.
14. Legacy migration provenance does not fabricate a registration or human approval.
15. Public feed excludes private history and applies explicit publication/consent gates.
16. Result history remains independent and append-only.

## 10. Decisions still open

Before executable DDL/API work:
- identify who may withdraw an entry and whether self-withdrawal has a cutoff;
- define disqualification authority, evidence and appeal process;
- decide whether reinstatement after withdrawal is supported;
- define formal reversal path for disqualification;
- define completion criteria and whether completion is automatic or an authorized closeout;
- choose optimistic version column or row-lock strategy consistently;
- finalize history retention, evidence storage and privileged maintenance controls;
- complete repository-wide consumer inventory and PostgreSQL 17 replay/testing.

## 11. Execution boundary

This is a documentation-only contract. It creates no migration, table, trigger, RPC, API, UI, ACL, backfill or production write. No test, build, migration replay, merge or deployment is claimed or authorized. Existing live `sports_events` and `sports_results` semantics remain unchanged.
