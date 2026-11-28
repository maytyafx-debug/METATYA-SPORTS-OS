# Competition Registration, Review & Disciplinary Authorization Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** proposed authorization contract; no role grants or implementation approved  
**Execution:** documentation only

## 1. Purpose and evidence boundary

This contract defines authorization boundaries for competition registration, participant lifecycle decisions, corrections, appeals and publication.

It is grounded in the current repository role matrix in `lib/tenancy/permissions.ts`:
- tenant roles currently declared: `owner`, `admin`, `referee`, `coach`, `staff`, `member`;
- owner/admin currently have broad member/event/result and membership-management capabilities;
- referee currently has member/event/result read and result-create capabilities;
- coach/staff/member currently have no general capabilities in that matrix;
- `canReadVolleyballOperations` is a separate role-level helper and is not proof of assignment-scoped authorization.

This contract does not claim that competition-specific roles, assignment tables, approval APIs, or RLS policies currently exist. Proposed scoped roles below are authorization grants layered on verified tenant membership and resource assignments; they must not be added to the existing role enum or treated as live permissions without a separate implementation decision.

## 2. Authorization invariants

1. **Deny by default:** every command requires an explicit capability for the exact action and resource.
2. **Tenant first:** resolve active tenant from authenticated server context; never trust tenant ID or actor role supplied by the client.
3. **Resource scope:** tenant membership alone is insufficient for operational roles. Validate active competition assignment, team assignment, official assignment or self/guardian relationship as applicable.
4. **Server-side decisions:** registration approval/rejection, participant status changes, disqualification, correction, appeal and publication are server commands, not writable status fields.
5. **Separation of duties:** where feasible, the same actor must not submit and approve the same request, impose and finally review a disciplinary decision, or approve and publish a contested correction.
6. **Conflict checks:** an actor who is the applicant, participant, guardian, coach/representative of the affected entry, or otherwise conflicted cannot make the final decision on that entry.
7. **Least privilege:** a role's read access does not imply write, approval, export, publication or history-maintenance authority.
8. **Audit:** every allow/deny decision for sensitive commands and every successful state transition records actor, tenant, resource, capability, assignment basis, timestamp and correlation ID; avoid logging sensitive payloads.
9. **No cross-tenant authority:** assignments, capabilities and references from another tenant never satisfy authorization.
10. **No implicit privilege inheritance:** coach, staff, referee or member role must not gain broad rights from a helper that only checks role names.

## 3. Capability vocabulary (proposed)

Capabilities should be action-specific and resource-scoped. Suggested names:
- `competition:read`
- `competition:manage`
- `registration:create_self`
- `registration:create_for_team`
- `registration:read_assigned`
- `registration:review`
- `registration:withdraw_self`
- `registration:withdraw_assigned`
- `participant:read_assigned`
- `participant:check_in`
- `participant:withdraw`
- `participant:disqualify`
- `participant:correct`
- `participant:reinstate`
- `participant:appeal_review`
- `result:submit`
- `result:approve`
- `result:correct`
- `publication:approve`
- `audit:read_restricted`

These names are a logical contract only. They are not present-day grants. Generic capabilities such as `admin` or `write` must not replace action-level checks for disciplinary, appeal, correction and publication commands.

## 4. Proposed authority matrix

All rows remain constrained by active tenant membership, resource scope, policy windows, conflict checks and server-side validation.

| Actor context | Read | Submit / operational action | Final decision |
|---|---|---|---|
| Tenant owner | Tenant-wide competition data, subject to privacy | Manage competition configuration and delegated assignments | May approve ordinary registration and operational decisions; sensitive disciplinary/appeal decisions require separation-of-duties controls |
| Tenant admin | Tenant-wide operational data required for duties | Manage competitions and assignments if explicitly delegated | Same restrictions as owner; no self-review or conflicted decision |
| Competition manager (proposed scoped assignment) | Assigned competition | Manage schedule and registration workflow | Review/approve/reject assigned registrations only if the assignment explicitly grants review authority |
| Registration reviewer (proposed scoped assignment) | Assigned registration queue and minimum eligibility data | Request clarification; record recommendation | Approve/reject only assigned requests; cannot alter participant identity or publish outcomes by implication |
| Referee / official | Assigned competition/matches and minimum necessary participant details | Check-in or record match/official observations only when assigned | No registration approval, disqualification, participant correction or appeal authority by virtue of referee role alone |
| Coach / team representative | Assigned team's relevant entries, roster and schedule | Submit team registration if authorized; request withdrawal; manage permitted roster data | Cannot approve own team's registration or decide a disciplinary case involving own team |
| Staff (scoped assignment) | Minimum data needed for assigned operational task | Check-in or clerical updates only if explicitly granted | No final registration, disciplinary, appeal or publication decisions by default |
| Member / applicant | Own registration, own participant status and own published results | Create own registration; withdraw own pending request; request permitted withdrawal/correction | No approval, disqualification, correction of canonical identity or publication authority |
| Guardian / authorized representative | Minor's permitted registration and status data under verified relationship | Submit/withdraw requests where competition policy permits | No review of own represented applicant's request; guardian consent does not itself grant public publication |
| Independent appeal reviewer (proposed scoped assignment) | Appeal packet with redacted minimum necessary evidence | Record appeal review | Decide appeal/reversal only when not involved in original decision and not conflicted |
| Public visitor | Explicitly published public projections only | None | None |

A competition assignment must carry explicit capability grants, validity interval, assignment scope and revocation state. A title or display label such as “مسئول مسابقه” is not itself an authorization token.

## 5. Workflow-specific gates

### 5.1 Registration submission

- Applicant identity must resolve to the authenticated member or an authorized team representative.
- Team submission requires an active team-management/representation assignment for the exact team.
- Submission creates a pending request only; it cannot set approved status or create a participant.
- Eligibility reads must be limited to the minimum fields required by the configured ruleset.
- Idempotency and duplicate-entry constraints are enforced independently of authorization.

### 5.2 Registration review and approval

- Reviewer must have `registration:review` on the exact competition and registration.
- Reviewer must not be the applicant, participant, guardian, team representative for the entry, or a conflicted party.
- Decision records actor, server timestamp, outcome and bounded reason.
- Approval and creation of exactly one canonical participant occur atomically.
- Rejection creates no participant.
- Reviewers cannot edit the applicant's subject identity to make an ineligible request pass. Corrections require a separate correction request and audited workflow.

### 5.3 Withdrawal

- Pending applicant self-withdrawal may be permitted until the configured cutoff; after cutoff, a reviewer/manager decision is required.
- Approved participant withdrawal requires the competition policy's authorized actor and reason.
- A coach may request withdrawal for an assigned team but cannot bypass any required team authorization or policy approval.
- Withdrawal preserves registration, participant, match and result history.
- Withdrawal cannot be used as a hidden substitute for disqualification.

### 5.4 Disqualification

- Disqualification requires an explicitly delegated disciplinary capability for the exact competition/participant.
- The decision must include a policy basis and bounded reason; evidence references are stored in an access-controlled evidence service, not copied into general audit text.
- The decision-maker cannot be the affected participant, their representative, their coach, the reporting party where policy defines conflict, or the original investigator when independent decision is required.
- The system records notice/decision metadata and appeal availability/deadline where the competition policy requires them.
- A referee's match observation or report is evidence/input, not automatic authority to disqualify at competition level.
- The decision does not erase existing results; result invalidation/correction requires its own authorized result workflow.

### 5.5 Appeal and reversal

- Appeal submission is separate from appeal adjudication.
- The original decision-maker and anyone materially involved in the original decision cannot be the final appeal reviewer.
- Appeal reviewer must hold an active, independent assignment for the exact competition/case.
- A successful appeal creates a new reversal/reinstatement event; it never deletes or rewrites the original decision.
- Appeal outcome does not silently restore results, standings or publication; dependent projections require separately authorized review and versioned recomputation.

### 5.6 Correction of approved participant data

- Correction requests and correction approvals are distinct actions.
- The approver must hold `participant:correct` and pass conflict checks.
- Before/after values, reason, actor and impact set are recorded in append-only history.
- Subject identity replacement uses explicit supersession/replacement links; it never silently moves historical results to another member/team.
- Category/ruleset correction must preserve the original approved ruleset snapshot and trigger review of dependent schedule, match and result records.

### 5.7 Publication

- Approval of registration or result is not publication consent.
- Publication requires a separate `publication:approve` grant and the applicable privacy/guardian consent gate.
- Public API reads only explicitly published projection rows; it does not query private registration or disciplinary history directly.
- Restricted audit/history access is separate from ordinary competition read access.

## 6. Assignment and revocation requirements

Any scoped assignment used in authorization must be:
- tenant-owned and linked to a verified principal;
- scoped to a competition, team, match or case as appropriate;
- capability-specific (not just a free-text role);
- effective-dated with start/end and revocation metadata;
- auditable on grant, change, expiry and revocation;
- checked at command time, including current status and effective interval.

Expired, revoked, suspended or cross-tenant assignments fail closed. A cached assignment cannot outlive its authoritative validity. Multi-person staffing and historical assignment changes must remain supported; a single “responsible user” field is insufficient.

## 7. Enforcement architecture

Authorization must be consistent across:
- UI visibility (usability only; never the security boundary);
- API route/server action;
- database RPC/transaction boundary;
- RLS and grants;
- file/evidence access;
- exports, reports, search and public projections.

Each command should pass a normalized authorization context containing authenticated principal, active tenant, requested capability, exact resource IDs and verified assignment evidence. The database must independently enforce tenant/resource relationships and prevent unauthorized direct writes. Do not assume an application helper alone protects direct SQL or alternate API paths.

No privileged service-role shortcut may bypass the same authorization policy. If a narrowly scoped SECURITY DEFINER RPC is necessary, fix its search_path, derive actor from `auth.uid()`, validate active tenant membership and resource assignment internally, and grant execute only to intended roles.

## 8. Required negative and positive tests

1. Member cannot approve own registration or another member's registration.
2. Coach cannot approve registration for their own assigned team.
3. Coach cannot access another team's private registration or roster.
4. Referee without exact competition/match assignment cannot check in or mutate match operations.
5. Referee cannot disqualify a competition participant solely because of referee role.
6. Staff without explicit capability cannot approve, withdraw, correct or publish.
7. Reviewer cannot decide a request where reviewer is applicant, guardian or representative.
8. Expired/revoked assignment is denied immediately at command time.
9. Cross-tenant assignment/resource ID combinations are denied.
10. Owner/admin actions still pass conflict and separation-of-duties gates.
11. Original disciplinary decision-maker cannot adjudicate the appeal.
12. Appeal reversal appends history and preserves original decision.
13. Registration approval is atomic with participant creation and history.
14. Direct API/RPC/database paths enforce equivalent authorization; hidden UI controls are not counted as protection.
15. RLS, exports, files, search and public projections do not leak restricted data.
16. No broad role helper silently grants operational writes to coach/staff/referee.

## 9. Unresolved product and governance decisions

Before implementation:
- approve the exact competition manager/reviewer/disciplinary/appeal assignment roles and who can grant them;
- decide whether owner/admin may make final disqualification decisions or only delegate them;
- define self-withdrawal cutoff and team-representative authority;
- define evidence access, retention and appeal deadlines;
- define guardian verification and consent policy for minors;
- decide which staff actions are clerical versus decision-making;
- define whether any two-person approval is mandatory for disqualification, reinstatement or identity replacement;
- reconcile this capability model with the complete live role/RLS/grant catalog and all API/RPC consumers.

## 10. Execution boundary

This is a documentation-only authorization proposal. It does not change `lib/tenancy/permissions.ts`, role enums, assignments, APIs, database schema, RLS, grants, ACLs, secrets or production data. No tests, build, migration replay, merge or deployment are claimed or authorized.
