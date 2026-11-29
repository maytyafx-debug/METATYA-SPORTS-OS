# Shared Sports Participant Registration, Attendance & Session Capacity Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** cross-domain design contract; policy and implementation gates remain open  
**Execution:** documentation only; no schema, API, UI, policy grant or production change

## 1. Purpose and scope

This contract connects registration, approved participation, session scheduling, attendance evidence and capacity accounting without collapsing their separate lifecycles.

It applies to shared sports operations such as:
- competition entry and competition-linked sessions;
- training programs, recurring training sessions and one-off activities;
- clinics, courses and other scheduled participation where a tenant explicitly enables attendance tracking.

It does not define sport-specific roster sizes, team lineup eligibility, scoring, result certification or discipline rules. Those remain in their dedicated contracts and sport adapters.

The governing rule is:

**A registration request is not an approved participant; an approved participant is not an attendance record; and an attendance record is not proof of competition result or public eligibility.**

## 2. Existing contracts and source reconciliation

Read this document together with:
- `COMPETITION_PARTICIPANT_IDENTITY_SOURCE_RECONCILIATION_2026-11-28.md`
- `COMPETITION_ENTRY_CARDINALITY_UNIQUENESS_AND_REENTRY_POLICY_2026-11-29.md`
- `COMPETITION_PARTICIPANT_LIFECYCLE_AND_IMMUTABLE_HISTORY_CONTRACT_2026-11-29.md`
- `COMPETITION_REGISTRATION_REVIEW_AND_DISCIPLINARY_AUTHORIZATION_CONTRACT_2026-11-29.md`
- `SHARED_SPORTS_SCHEDULING_CAPACITY_AND_RESOURCE_ALLOCATION_CONTRACT_2026-11-29.md`
- `SHARED_SPORTS_SCHEDULE_CHANGE_CANCELLATION_AND_NOTIFICATION_LIFECYCLE_CONTRACT_2026-11-29.md`
- `architecture/COMPETITION_ENGINE_DDL_DESIGN.md`
- `COMPETITION_SOURCE_CONSUMER_INVENTORY_2026-11-28.md`

Current source evidence is bounded:
- `sports_events` is the existing live tenant-scoped event entity; it must not be renamed, duplicated or silently reinterpreted as a session table.
- `sports_results` is the existing member-event result relation; it is not attendance.
- The proposed `sports_competition_registrations` and `sports_competition_participants` are design entities, not verified live tables.
- The canonical approved competition-entry identity remains `sports_competition_participants`. Registration remains an application/request, never a participant identity.
- Existing volleyball team/competition endpoints and source migration are sport-specific legacy surfaces, not proof of a shared registration or attendance implementation. The volleyball migration previously inspected is unledgered and absent from the live catalog.
- The reviewed PR changed-file inventory contains no shared registration/check-in/attendance API. This is not a claim that every repository surface has been exhaustively inventoried.

No table, route, migration or attendance workflow is asserted to exist merely because it appears as a logical name in this contract.

## 3. Domain boundaries and canonical identities

### 3.1 Registration request

A registration is an application to participate in a specific governed offering:
- one tenant;
- one registration target (for example, competition, course, training program or explicitly configured event);
- one applicant subject and subject type;
- optional target-specific category or eligibility context;
- submitter/representative provenance;
- idempotency key and immutable submission/decision history.

The request can be pending, approved, rejected or withdrawn according to its own workflow. A pending or rejected request does not consume confirmed-participant capacity unless an explicit, separately approved waitlist/hold policy says otherwise.

### 3.2 Canonical participant identity

For competition entries, `sports_competition_participants` remains the only canonical approved entry identity. It is created atomically with an authorized registration approval, at most one participant per registration, and is the identity used by competition schedule, match participation, results and standings.

For non-competition programs or open training, this document does **not** authorize reusing a competition participant row as a generic enrolment record, nor creating a duplicate global participant master. The product must first identify the existing canonical member/team subject and define a typed program-enrolment relationship. The enrolment must reference the subject or the appropriate domain-specific approved identity, with tenant-aware constraints.

Where a session belongs to a competition, attendance references the canonical competition participant ID—not the registration ID, member display name, team-detail adapter or client-provided free text.

Where a session belongs to a non-competition program, attendance references the approved enrolment/participation identity selected by that program's separately approved model. The API must make the subject kind explicit and must never accept an ambiguous bare UUID.

### 3.3 Session identity

A session is one scheduled occurrence that can have its own capacity, attendance window and operational status. It must be anchored to exactly one authoritative parent context:
- a schedule occurrence belonging to an event or competition;
- a session generated by a program/course recurrence;
- or an explicitly configured standalone activity.

A session is not the same thing as:
- the parent event or competition;
- a facility booking;
- a schedule proposal;
- a recurring series/template;
- a registration request;
- an attendance row.

Do not create a parallel session master if an existing canonical schedule occurrence already provides the required stable identity and lifecycle. Before implementation, reconcile the actual schedule model and choose one canonical session key. A recurring template may generate distinct occurrence IDs; attendance always attaches to the occurrence, never just to the recurrence rule.

### 3.4 Attendance record

Attendance is evidence of a participant's presence at one specific session occurrence. It is keyed by tenant, session and typed canonical participant/enrolment identity. It must not create or modify the participant's registration approval, global participation status, team membership or result.

## 4. Registration-to-session eligibility

A participant may attend a session only when all required conditions hold at the authoritative command time:
1. the session exists, belongs to the active tenant and is in an attendance-eligible state;
2. the participant/enrolment identity belongs to the same tenant and is valid for the session's parent context;
3. required registration is approved and not withdrawn, rejected, disqualified or otherwise ineligible under the applicable policy;
4. the participant is eligible for the session's category, age band, program, roster or other typed constraints;
5. the session has not passed its configured attendance cutoff, unless an authorized late check-in exception is granted;
6. the participant has not already consumed an incompatible slot or been booked into a conflicting session under the applicable double-booking policy;
7. required guardian relationship and consent checks are satisfied for minors;
8. the actor has the exact check-in/attendance capability for this session.

Do not infer eligibility from tenant membership, coach relationship, a historical registration, a public profile or a previous session attendance.

A competition-level approval does not automatically authorize attendance at every session in the tenant. Session linkage and eligibility scope must be explicit.

## 5. Attendance state model

Attendance should be modeled as a per-session participation record with a controlled lifecycle, not a mutable boolean.

Recommended current-state vocabulary:
- `expected`: eligible/confirmed for the session; no presence has yet been recorded;
- `present`: arrival has been recorded;
- `completed`: attendance interval has been closed under the session's completion policy;
- `no_show`: attendance window closed without a valid arrival;
- `excused_absence`: absence accepted by an authorized policy decision;
- `cancelled`: the session or the participant's attendance expectation was cancelled before the session, without asserting presence.

These states are distinct from registration and participant lifecycle statuses. In particular:
- registration approval does not mean present;
- `no_show` does not mean withdrawn or disqualified;
- excused absence does not create attendance credit unless the program explicitly defines that rule;
- session cancellation must not be counted as participant absence;
- a participant's global status must not be rewritten by a session-level attendance outcome.

### 5.1 Arrival and departure evidence

Where the activity requires duration or exit tracking, record separate arrival and departure events:
- `checked_in_at` is server-recorded arrival time;
- `checked_out_at` is server-recorded departure time;
- late arrival and early departure are derived from configured session windows and policy, not user-editable labels;
- a missing checkout is not automatically proof of early departure;
- an attendance record may remain present/open until a trusted closeout or explicitly authorized correction.

A simple check-in-only activity may omit checkout entirely. Do not force collection of unnecessary location, biometric or device telemetry.

### 5.2 Time semantics

- Store authoritative instants as timezone-aware timestamps.
- Store the session's IANA timezone and configured local attendance window.
- Derive late/early classifications using the session's versioned policy and schedule version.
- Preserve both event time and recorded time where an authorized offline/manual workflow can enter delayed evidence.
- Client clocks are advisory only; server time is authoritative for online commands.
- An offline/imported record must be explicitly labeled with source and verification status; it must not masquerade as a live server check-in.

## 6. Check-in, check-out and correction commands

Attendance changes must use explicit server commands:
- open attendance/check-in window;
- check in participant;
- check out participant;
- mark no-show after the window closes;
- excuse absence;
- correct an attendance fact;
- void an erroneous attendance record;
- close session attendance.

Every command must:
1. authenticate the actor and resolve tenant from trusted session context;
2. authorize the exact session and action;
3. validate participant/enrolment eligibility and session state;
4. load the current attendance/session version and reject stale commands;
5. enforce idempotency and duplicate constraints;
6. append an immutable event and update the materialized current state atomically;
7. return committed state only after transaction success.

### 6.1 Duplicate and repeated scans

- A repeated scan with the same idempotency key and same payload returns the original outcome without adding another arrival event.
- Reuse of the same key with a different payload is rejected.
- A second independent check-in while an attendance interval is already open is rejected or treated as a verified duplicate according to a deterministic policy; it must not create a second attendance row.
- Multiple devices or operators racing to check in the same participant must serialize; only one canonical arrival event is accepted.
- Repeated check-out after a completed checkout is idempotent only when it is the same command; otherwise it is rejected and requires correction authority.
- A participant cannot be checked into two overlapping sessions where the program's conflict policy prohibits overlap.

### 6.2 Corrections

Corrections are append-only compensating facts, never edits that erase the original record.

A correction must identify:
- original attendance event/record;
- correction type and bounded reason;
- actor principal and capability/assignment basis;
- recorded time and, when justified, corrected effective time;
- minimal before/after delta;
- evidence reference when policy requires it;
- correlation and idempotency identifiers.

Corrections to a participant/session identity require a controlled void-and-replace operation with explicit links; do not silently move attendance to another participant or session. Correcting a late/early classification should preserve the original timestamps and policy version. Corrections after session close may require independent reviewer approval under a policy defined before implementation.

Ordinary application roles must not update/delete attendance history. Privileged maintenance is not a normal correction path and must itself be independently audited.

## 7. Capacity and occupancy accounting

Capacity is a server-enforced invariant, not a client-side counter.

Each session needs a versioned capacity policy with:
- a maximum accepted occupancy or an explicit unlimited state;
- the unit being counted (individual participant, team entry, team roster member, seat/resource unit or other typed unit);
- the counting rule and its version;
- whether capacity is reserved at registration approval, session confirmation or check-in;
- any authorized temporary hold/waitlist rule and expiration;
- treatment of staff, guardians, guests and operational personnel;
- whether no-show releases a future slot and at what policy-defined point.

Do not assume that every team counts as one seat or that every roster member counts individually. The sport/program adapter defines the counting unit. The shared core enforces the resulting typed count consistently.

### 7.1 Recommended baseline counting

Unless a session-specific approved policy says otherwise:
- count only approved, eligible and confirmed participants whose session allocation is active;
- pending/rejected/withdrawn registrations do not consume confirmed capacity;
- disqualified participants are not eligible for new attendance allocation;
- cancelled session allocations do not count;
- waitlist entries do not consume confirmed capacity;
- a no-show does not retroactively erase the historical allocation or attendance evidence;
- staff/guardians/guests count only when the configured capacity unit explicitly includes them.

If capacity is reserved at approval, the reservation remains until an explicit withdrawal/cancellation/expiry transition. If capacity is consumed only at check-in, registration may exceed the physical session limit and must be clearly represented as unreserved/waitlisted; it must not be described as a confirmed seat.

The product must choose one reservation point per session type. Do not mix approval-time and check-in-time counting in one capacity total without separate, clearly labeled counters.

### 7.2 Atomic over-capacity prevention

Capacity check and allocation must happen in the same authoritative transaction as approval/allocation/check-in, according to the chosen reservation point.

- Serialize competing allocations using a database-enforced strategy appropriate to PostgreSQL 17 (for example, a locked capacity row or a transactionally maintained allocation counter with a unique idempotent allocation record).
- Do not rely on a read-then-write check in an API route.
- Recheck capacity under lock at command time.
- A failed allocation must leave no partial approval, participant, attendance or audit event.
- A capacity decrease below current committed allocations is rejected unless an explicit authorized remediation plan resolves the excess; never silently remove confirmed participants.
- Capacity increase and release must be versioned and audited.
- A retry must not consume capacity twice.
- A session's capacity version must be bound to any preview/confirmation flow.

No specific SQL locking or constraint implementation is prescribed until the final schema and PostgreSQL 17 replay evidence are available.

## 8. Double booking and resource conflicts

The session allocation workflow must check the applicable conflict dimensions:
- participant identity;
- team or roster membership at the relevant time;
- coach/assigned personnel where participation requires them;
- facility and resource reservations;
- session time and configured setup/teardown buffers;
- participant's existing confirmed session allocations.

Use half-open time intervals `[start, end)` consistently. A conflict is checked using the authoritative session occurrence and resource intervals, not display strings.

The core must not infer a participant's availability from attendance history alone. An absent participant may still have held a reserved place until the policy releases it.

A team roster conflict must use the sport adapter's historical membership and lineup rules. A team registration does not mean every team member is automatically allocated to every session.

## 9. Session changes, cancellation and closure

Attendance is bound to a stable session occurrence and schedule version.

- Rescheduling must revalidate participant eligibility, double-booking and capacity for the new interval.
- If an existing session is moved, retain the same occurrence identity only if the schedule contract defines it as the same occurrence; otherwise create a new occurrence and explicitly supersede/link the old one.
- Never transfer attendance to a new occurrence silently.
- Venue/capacity changes must use the schedule change command and preserve previous reservations and capacity state.
- Cancelling a session sets its own cancellation state and closes/reconciles expected attendance without marking participants no-show.
- Parent event/competition cancellation must follow the explicit cascade scope in the schedule change contract.
- Closing attendance freezes ordinary check-in commands but leaves authorized correction workflows available.
- Completed attendance history remains queryable under retention and privacy rules.

Notifications must be emitted only from committed state transitions through the transactional outbox contract. No attendance notification is sent for a rolled-back command.

## 10. Authorization and separation of duties

All access is tenant-scoped, resource-scoped and deny-by-default.

Proposed capability vocabulary (not current grants):
- `session:read_assigned`
- `session:manage_attendance`
- `attendance:check_in`
- `attendance:check_out`
- `attendance:mark_no_show`
- `attendance:excuse_absence`
- `attendance:correct`
- `attendance:review_correction`
- `attendance:read_restricted`
- `capacity:manage`
- `capacity:override`

Rules:
- Tenant owner/admin authority must still be checked against the exact resource and privacy policy.
- A coach may check in participants only if an explicit active assignment grants that capability for this session/program; coach role alone is insufficient.
- A referee/official role does not automatically grant training attendance or registration-review authority.
- Clerical staff may record check-in only within assigned scope and cannot decide absence excuses or approve their own correction.
- A participant may view their own attendance and submit a correction request; they cannot rewrite authoritative attendance.
- A guardian may view/act only through a verified, current guardian relationship and limited consent policy.
- A person cannot approve their own attendance correction or override a capacity conflict where separation-of-duties applies.
- Sensitive correction and capacity overrides require reason, audit and optionally a second independent reviewer according to policy.
- Background jobs may close windows or derive no-show only under a narrow, versioned system policy; they do not inherit a human user's permissions.

The current repository role matrix does not establish these capabilities. Do not add broad coach/staff grants or wire proposed assignment checks until membership, assignment source, RLS and API authorization contracts are reconciled.

## 11. Privacy, minors and public projections

Attendance is private operational data by default.

- Public event calendars may expose published schedule details, not participant attendance lists.
- Public results remain governed by the separate result publication contract; attendance does not imply a result or ranking.
- Do not expose attendance status, arrival/departure times, absence reasons, guardian identity, contact data or correction notes in public pages, search indexes, exports or notifications without a specific lawful/consented publication policy.
- For minors, verify the guardian relationship and the scope/duration of consent. A guardian relationship alone is not blanket permission for public disclosure.
- Collect only data necessary for attendance; do not require biometrics, precise location or device fingerprinting as a default.
- Apply purpose limitation, retention schedule, access logging and export restrictions.
- Redact private absence reasons and evidence from ordinary operational logs.
- A public aggregate count must be privacy-safe and must not permit inference about an individual in a small group.

## 12. Audit, event sourcing and operational state

Keep the authoritative attendance event history separate from the current attendance projection and from registration/participant history.

Each event should retain:
- stable event ID;
- tenant, session and typed participant/enrolment identity;
- event type and prior/resulting attendance state;
- actor principal or narrowly defined system actor;
- authorization/capability and assignment basis;
- server recorded time and effective time where applicable;
- schedule/capacity/policy versions;
- reason code and minimal correction delta;
- idempotency key reference and correlation ID;
- provenance (online command, verified manual entry, import, system closeout).

History is append-only. Current-state projections may be rebuilt from events only if deterministic replay and reconciliation are proven. Do not use the event log as an excuse to retain excessive personal data.

Maintain separate operational facts for:
- registration review;
- participant lifecycle;
- session allocation/capacity reservation;
- attendance interval;
- correction/appeal;
- notification delivery.

One workflow's status must never overwrite another workflow's history.

## 13. API, concurrency and failure semantics

Any future API must:
- derive tenant and actor from authenticated server context;
- accept typed participant/session identifiers and expected versions;
- reject unknown fields and invalid state transitions;
- use bounded payloads and controlled reason codes;
- apply per-tenant/session rate limits to scan/check-in endpoints;
- use idempotency keys with defined retention and payload binding;
- prevent enumeration of other tenants' participants/sessions;
- avoid returning private attendance details to unauthorized roles;
- distinguish capacity conflict, eligibility failure, stale version, duplicate command and authorization denial.

Concurrent commands must be safe under retries and network timeouts. If a client loses the response after commit, repeating the same idempotent command returns the original committed result. If the first command did not commit, retry may proceed after fresh validation.

No command may report success based only on a prior capacity read or a client-side optimistic counter.

## 14. Required verification before implementation

1. Tenant A cannot read, allocate, check in, correct or export Tenant B attendance.
2. A registration request cannot be used as a participant identity.
3. Competition attendance references only the canonical participant ID.
4. A non-competition session uses an explicitly typed approved enrolment identity, not an ambiguous UUID.
5. A pending/rejected/withdrawn registration cannot check in.
6. A withdrawn/disqualified participant cannot receive a new allocation unless an approved reinstatement/eligibility decision exists.
7. Registration approval and participant creation are atomic; attendance is not created implicitly.
8. A check-in never creates or changes registration approval.
9. Repeated identical check-in is idempotent and does not duplicate capacity or history.
10. Reusing an idempotency key with a different payload is rejected.
11. Two concurrent check-ins for one participant/session create one canonical arrival.
12. Two concurrent allocations at the last available place cannot both exceed capacity.
13. Capacity is counted using the configured unit; team and individual counting are not conflated.
14. Pending/waitlist/no-show/withdrawn states follow the selected reservation point and are not double-counted.
15. A capacity decrease cannot silently evict confirmed participants.
16. Double-booking checks include participant, required personnel, team/roster and facility conflicts as configured.
17. A stale schedule or capacity version is rejected without overwriting newer state.
18. A check-in for one session cannot be attached to another session or tenant.
19. Late arrival/early departure derive from versioned windows and timezone, not client labels.
20. Missing checkout is not automatically classified as early departure.
21. No-show is recorded only after the configured window and does not change global participant status.
22. Session cancellation does not create no-show or erase prior attendance.
23. Corrections append a linked event and preserve original facts.
24. Ordinary roles cannot update/delete attendance history.
25. A coach without the exact session assignment/capability cannot record attendance.
26. A conflicted actor cannot approve their own sensitive correction or override.
27. Guardian access and consent are verified and scoped for minors.
28. Public pages, feeds, search and exports do not leak attendance or private absence details.
29. Notifications are emitted only after commit and respect current consent/eligibility.
30. Replay/reconciliation of the immutable event stream reproduces the current attendance projection.
31. Existing `sports_events`, `sports_results`, facility booking and public schedule semantics remain unchanged.
32. The full migration chain replays on a disposable PostgreSQL 17 restore before any production proposal.

## 15. Decisions required before executable implementation

The product owner must decide, per session type:
- which parent entity creates the canonical session occurrence and how it maps to the existing schedule model;
- whether a registration is required, optional or replaced by open attendance;
- canonical non-competition enrolment identity and supported subject types;
- capacity counting unit (individual, team, roster member or other typed unit);
- whether capacity is reserved on approval, session confirmation or check-in;
- waitlist/hold rules, expiration and promotion authority;
- attendance opening/closing windows and late-arrival tolerance;
- whether checkout is required and how incomplete intervals are handled;
- no-show and excused-absence authority and consequences;
- whether absence affects future allocations or membership (never by implicit status mutation);
- double-booking override authority and conflict exceptions;
- correction windows, evidence requirements and second-review thresholds;
- guardian verification/consent and privacy retention policy;
- offline/manual attendance source trust and reconciliation;
- event history retention and idempotency retention periods.

These decisions must be confirmed before DDL, API or UI behavior is frozen. Recommended defaults in this contract are safe baselines, not live product policy.

## 16. Implementation gates and execution boundary

Before any implementation:
1. complete repository-wide inventory of registration, enrolment, schedule occurrence, attendance, check-in, capacity, waitlist, exports, reports, jobs, notifications, RPCs and RLS;
2. reconcile all proposed entities against the live migration ledger and PostgreSQL 17 catalog;
3. choose one canonical session identity and one typed attendance participant reference;
4. settle the policy decisions above;
5. design tenant-aware composite foreign keys, uniqueness, append-only history, transaction locks and RLS/API parity;
6. run positive/negative cross-tenant, duplicate, concurrency, privacy and correction tests on a disposable PostgreSQL 17 restore;
7. obtain explicit approval before any production DDL/DML/ACL, merge or deployment.

This document is architecture only. It creates no table, column, index, trigger, function, RPC, migration, API, UI, role grant, RLS policy, backfill, attendance record, notification provider or production write. No test, build, migration replay, restore, merge or deployment is claimed or authorized.
