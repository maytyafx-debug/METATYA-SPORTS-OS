# Shared Sports Schedule Change, Cancellation and Notification Lifecycle Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 (Draft; open; not merged)  
**Status:** Architecture contract / documentation only — not executable DDL  
**Scope:** Controlled schedule changes, rescheduling, venue changes, substitutions, cancellation, release coordination and privacy-safe notifications

## 1. Purpose and relationship to existing contracts

This contract defines how an already planned sports activity changes after creation. It complements, and does not replace:

- `docs/EVENT_COMPETITION_RESULT_CONTRACT_RECONCILIATION_2026-11-28.md` — event identity, publication and result boundaries;
- `docs/SHARED_SPORTS_SCHEDULING_CAPACITY_AND_RESOURCE_ALLOCATION_CONTRACT_2026-11-29.md` — canonical schedule direction, resource reservations, capacity and conflict enforcement;
- `docs/TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md` and `docs/SHARED_SPORTS_ASSIGNMENT_TEMPORAL_INTEGRITY_DELEGATION_AND_CONFLICT_CONTRACT_2026-11-29.md` — scoped and time-bound personnel authority;
- `docs/COMPETITION_PARTICIPANT_LIFECYCLE_AND_IMMUTABLE_HISTORY_CONTRACT_2026-11-29.md` — participant identity and lifecycle;
- `docs/COMPETITION_REGISTRATION_REVIEW_AND_DISCIPLINARY_AUTHORIZATION_CONTRACT_2026-11-29.md` — review, separation of duties and authorization;
- the existing public facility booking contract and facility migrations — facility booking, operating hours, blocks and public availability.

The goal is one auditable change workflow across events, competition sessions, team activities and other shared schedule entries. It is not a second calendar, booking engine, assignment engine or messaging platform.

No database, API, UI, RPC, trigger, policy, grant, notification provider, secret or production data is modified by this document.

## 2. Source inspection findings

The following current branch sources were inspected:

- `app/api/sports/events/route.ts`
- `app/api/sports/facility-bookings/route.ts`
- `app/api/sports/facility-calendar/route.ts`
- `app/facilities/calendar-manager.tsx`
- `docs/EVENT_COMPETITION_RESULT_CONTRACT_RECONCILIATION_2026-11-28.md`
- `docs/SHARED_SPORTS_SCHEDULING_CAPACITY_AND_RESOURCE_ALLOCATION_CONTRACT_2026-11-29.md`
- `docs/PUBLIC_FACILITY_BOOKING_CONTRACT.md`

Observed boundaries:

1. The event route exposes GET and POST. The inspected route does not provide event PATCH/DELETE or a dedicated event change-history workflow.
2. The facility booking route exposes POST for pending requests and PATCH for manager decisions among approved, rejected and cancelled. The route does not provide a full reschedule command or immutable change history contract.
3. Facility blocks can be cancelled through a tenant-scoped PATCH operation. This is a block lifecycle, not a schedule cancellation workflow.
4. Facility booking and block database audit mechanisms exist in feature-branch migrations, but they do not constitute a cross-resource schedule-change journal.
5. The public facility calendar is an availability snapshot; it is not a participant notification system.
6. The inspected event create route stores event date and free-text location. It does not establish a canonical schedule-entry change lifecycle.
7. No schedule notification outbox or cross-resource change orchestration was established by the inspected files.

These findings describe the inspected branch sources only. They do not establish live database state or runtime correctness.

## 3. Core invariants

1. Every accepted change is authorized, tenant-scoped, validated against current authoritative state and recorded with immutable provenance.
2. A change command either commits all required state transitions or commits none.
3. A failed validation or conflict leaves the previous schedule and reservations intact.
4. A change never silently overwrites the previous time, venue, assignment or decision.
5. A schedule entry has one current version and a traceable sequence of prior versions.
6. Resource reservations and personnel assignments remain their own canonical records; schedule changes coordinate them rather than copying them into a parallel table.
7. Notifications are consequences of committed changes, never evidence that a change was committed.
8. Public disclosure is independently governed from internal operational updates.
9. A cancellation is not deletion. Historical events, results, participant records, bookings and audit facts remain available under their respective access policies.
10. Tenant isolation, authorization and conflict checks cannot be bypassed by notification or retry paths.

## 4. Change command model

All material changes should be represented as explicit commands, not arbitrary partial object updates. The command vocabulary includes:

- `publish_schedule`
- `reschedule_schedule`
- `change_venue`
- `change_capacity`
- `replace_assignee`
- `release_assignee`
- `cancel_schedule`
- `reinstate_schedule` (only if a product policy explicitly permits it)
- `complete_schedule`
- `correct_schedule_metadata`

Each command carries, at minimum:

- tenant and target schedule identity;
- expected current version (optimistic concurrency token);
- command/idempotency key;
- authenticated actor resolved server-side;
- requested change and controlled reason code;
- human-readable rationale when the change is material;
- effective time where future-dated changes are supported;
- correlation ID for all related reservation, assignment, audit and notification records.

The client must not supply authoritative actor identity, tenant membership, role grants, review timestamps or prior state. The server resolves these from authenticated context and authoritative records.

A command must not accept a client-provided full "before" snapshot as evidence. The server loads the authoritative current version and constructs the audit delta.

## 5. Versioning and concurrent edits

A schedule entry should have a monotonically increasing version or equivalent concurrency token.

- Every accepted material change increments the version exactly once.
- A command must include the version it was based on.
- If the stored version differs, reject with a conflict response (for example HTTP 409) and return only safe current-state metadata.
- Never use last-write-wins for time, venue, capacity, assignment, publication or cancellation decisions.
- Retrying the same idempotency key and same canonical payload returns the original command outcome; reusing the key with a different payload is rejected.
- Two distinct commands based on the same version cannot both silently succeed.
- A correction after a committed change is a new command and new version, not mutation of the prior audit entry.

The exact version column and command journal schema are future DDL decisions and must be reconciled with the canonical schedule identity before implementation.

## 6. Rescheduling workflow

A reschedule changes the activity interval and may affect venue, staff, participants, capacity, travel buffers and public information.

Required sequence within one authoritative transaction or a rigorously equivalent atomic workflow:

1. Authenticate actor and resolve active tenant membership.
2. Authorize the exact schedule resource and change capability.
3. Load the schedule, expected version, parent event/competition state and all linked future reservations and assignments.
4. Validate the proposed new interval, timezone and local display rules.
5. Recompute activity and protected reservation intervals, applying setup/teardown buffers exactly once.
6. Recheck all facility, person, team, participant, equipment and capacity conflicts for the new interval.
7. Determine which existing reservations/assignments remain valid and which require replacement or release.
8. Acquire all required resource locks in deterministic order.
9. Create or update the required future reservation state and end/supersede affected assignments using the approved temporal assignment contract.
10. Append immutable change history and update the schedule version.
11. Insert notification-outbox events in the same transaction.
12. Commit; only after commit may asynchronous delivery begin.

If any required resource cannot be secured, the entire change fails unless the user explicitly chose a supported "time proposed / venue pending" planning transition. That transition must not misrepresent the schedule as confirmed.

A proposed time is not a confirmed reschedule. The current published schedule remains authoritative until the new state and required reservations commit.

## 7. Venue change workflow

A venue change is not a text-only edit when a facility booking exists.

- Resolve the destination facility by ID within the same tenant.
- Check active status, capacity, opening hours, local timezone, blocks and reservation conflicts.
- Reserve the new facility before releasing the old approved reservation, in one atomic transaction where supported.
- If the new facility cannot be secured, preserve the old reservation and old published venue.
- On successful commit, release/cancel the old future reservation with an explicit reason and create/confirm the new reservation.
- Preserve both booking identities and their relationship to the change command.
- If the schedule has no existing facility booking, do not fabricate one; follow the facility booking workflow and policy.
- If a facility reservation is independent of a schedule, it remains independent unless an explicit authorized linking command is accepted.
- A facility booking from another tenant can never be attached.

The old reservation must not be released first and the new reservation attempted later in a way that can strand the schedule without its previously confirmed venue.

## 8. Personnel and team substitution

Replacing a coach, staff member, official or team representative is a temporal assignment change, not a display-name edit.

- Identify the principal by authenticated `user_id`; keep `member_id` as a domain profile only.
- Verify the replacement's active tenant membership, eligibility, role/duty and resource-specific authorization.
- Check the replacement's existing overlapping commitments and conflict-of-interest rules.
- Require confirmation when the assignment policy or duty type requires it.
- End or supersede the outgoing assignment at a defined effective instant and create the replacement assignment with a traceable link to the change.
- Preserve the prior assignment interval and audit history.
- Do not backdate or rewrite history to make the replacement appear to have always held the role.
- Do not inherit privileges from the outgoing assignee.
- Do not notify the replacement that they are appointed until the assignment transaction commits and any required acceptance state is satisfied.
- A proposed replacement remains proposed; it does not silently displace the currently confirmed assignee.

A team or participant substitution must use the canonical participant/roster lifecycle and sport-specific eligibility rules. It must not rewrite an existing participant identity, result, match history or official record.

## 9. Capacity change

A capacity reduction may conflict with already confirmed participants or reservations.

- Recompute confirmed attendance using canonical participant/roster identities and the applicable sport extension's counting policy.
- Do not silently remove participants to satisfy a lower capacity.
- If confirmed attendance exceeds the proposed capacity, reject the change or require an explicit separately authorized exception/relocation plan.
- Pending registration requests are not confirmed attendees by default.
- Capacity increase must still respect the physical facility and any equipment/operational limits.
- Preserve the prior capacity and the actor/reason for each accepted change.
- Public availability and registration eligibility must be recalculated only after the authoritative capacity change commits.

## 10. Cancellation semantics

Cancellation is an explicit state transition with reason, actor and effective time. It must not delete the schedule, event, competition, participant, result, booking, assignment or audit rows.

A cancellation command must:

1. Verify the actor has cancellation authority over the exact resource.
2. Load current version and determine whether the schedule is draft, published, in progress, completed or already cancelled.
3. Apply policy-specific restrictions (for example, completed activities require a correction/dispute workflow, not ordinary cancellation).
4. Record a controlled cancellation reason and optional rationale.
5. Mark the schedule cancelled and preserve its prior published state in history.
6. Cancel/release future linked facility bookings and future assignments according to their own lifecycle contracts.
7. Preserve historical and already elapsed commitments; do not retroactively erase attendance or results.
8. Determine whether parent event/competition cancellation is requested. A child schedule cancellation must not automatically cancel the entire event or competition.
9. Insert notification events only for audiences entitled to receive them.
10. Commit all required state transitions atomically or use a durable saga with explicit pending/failed compensation states where cross-system atomicity is impossible.

### 10.1 Parent cancellation

Cancelling an event or competition with multiple child schedule entries requires an explicit scope:

- cancel one schedule entry;
- cancel selected future schedule entries;
- cancel all future schedule entries;
- cancel the parent itself and apply a policy-defined cascade.

No implicit cascade is permitted. The command preview must enumerate the affected schedule entries, bookings and assignments before the authorized actor confirms a broad cancellation.

A parent cancellation cannot erase completed sessions or published results. Historical child entries remain queryable under the tenant's retention policy.

### 10.2 Reinstatement

Reinstatement is not a generic reverse toggle. It must be a new authorized command that rechecks current facility availability, staff assignments, participant capacity, competition status and all current conflicts. It creates new reservations/assignments where needed and preserves the cancellation event. A previously released booking or assignment is not silently reactivated.

## 11. Notification architecture

Use a transactional outbox pattern for application-generated notifications.

- The authoritative state change and outbox event are written in the same database transaction.
- A separate worker delivers committed outbox events asynchronously.
- Delivery attempts, provider response category, retry schedule and terminal outcome are recorded without storing unnecessary message contents or secrets.
- A failed delivery never rolls back a valid schedule change.
- An uncommitted/rolled-back command never produces a deliverable success notification.
- Delivery is at-least-once unless a provider-specific idempotency guarantee is proven; consumers must deduplicate by stable event ID.
- Never claim exactly-once delivery without evidence.

Outbox events should contain stable IDs and minimal routing metadata, not a copy of a full participant or member profile. The delivery worker rechecks current recipient eligibility, consent and tenant status at send time.

## 12. Notification audiences, consent and privacy

Audience selection is event-specific and purpose-limited. Potential audiences include:

- schedule owner/authorized organizers;
- assigned coaches, officials and staff;
- confirmed participants or team contacts;
- guardians only where the applicable age/consent policy authorizes it;
- facility managers when their facility reservation changes;
- public subscribers only for explicitly published public schedule changes.

Rules:

1. Do not assume every tenant member wants every notification.
2. Respect channel consent, opt-outs, contact verification, quiet hours and communication preferences.
3. Distinguish operationally essential notices from optional reminders and promotional messages.
4. Do not expose recipient lists to other recipients; use individual or privacy-safe delivery.
5. Public notifications contain only public schedule fields.
6. Private reasons, medical details, disciplinary information, contact details and internal decision notes are never included in general schedule notifications.
7. A guardian is not automatically authorized merely because a participant is a minor; apply the verified guardian relationship and consent policy.
8. If a recipient's consent or contact eligibility is unknown, do not infer consent. Use an authorized in-app inbox or omit that channel until policy is established.
9. Never send sensitive details through an unverified channel.
10. Record the policy/version used for audience selection without copying sensitive data into the outbox.

## 13. Notification event catalogue

The initial event catalogue should be small and versioned:

| Event | Eligible audience | Minimum content |
|---|---|---|
| `schedule_published` | Authorized subscribed participants/team contacts and assigned personnel | Public/authorized title, date, time, venue if confirmed |
| `schedule_time_changed` | Affected confirmed participants and assigned personnel | Previous and new time, timezone, action needed |
| `schedule_venue_changed` | Affected participants, assigned personnel, facility managers | Previous and new venue, confirmed status |
| `schedule_cancelled` | Affected confirmed audience | Cancellation, effective date/time, approved public reason |
| `assignment_proposed` | Proposed assignee | Duty, interval, response action; no claim of confirmed appointment |
| `assignment_confirmed` | Confirmed assignee and authorized organizer | Duty and interval |
| `assignment_released` | Outgoing assignee and authorized organizer | Effective release and safe operational context |
| `capacity_changed` | Only users whose registration/attendance eligibility is affected | Updated capacity and required next step |
| `facility_booking_decision` | Requester and authorized facility manager | Decision and safe reason category |
| `schedule_reinstated` | Previously affected eligible audience | New confirmed schedule details |

Do not send duplicate messages when multiple underlying records change as part of one command. Group them under one change/correlation ID and render a coherent summary.

## 14. Delivery, retry and failure handling

- Use bounded exponential backoff with jitter for transient provider failures.
- Classify permanent failures (invalid address, revoked consent, blocked destination) separately from transient failures.
- Do not retry permanent failures indefinitely.
- Maintain a dead-letter/needs-review state for exhausted or ambiguous deliveries.
- Avoid leaking provider error payloads to public clients.
- Redact secrets, tokens, full contact data and message bodies from logs.
- Rate-limit per tenant, recipient and event type to prevent accidental notification storms.
- Collapse superseded pending notifications when a later change makes the earlier notice stale; retain the delivery audit and mark the old item superseded.
- A recipient who is no longer eligible at send time must not receive a stale notification.
- A provider timeout after successful remote acceptance may lead to duplicate delivery; stable event IDs and provider idempotency should reduce, not falsely promise to eliminate, that risk.

## 15. User experience and confirmation

For material changes, the UI should present a server-generated impact preview before final confirmation.

The preview should identify:

- current and proposed time/venue/capacity;
- affected facility reservations;
- affected personnel and assignment changes;
- participant/team capacity impact;
- conflicts and unresolved dependencies;
- who will be notified by channel category, without exposing other recipients;
- whether the change will be public;
- any item that remains pending rather than confirmed.

The preview is advisory and may become stale. The final command must revalidate all conditions transactionally. Confirmation must bind to the expected schedule version and command payload.

The UI must clearly distinguish:
- proposed;
- awaiting resource confirmation;
- confirmed;
- changed;
- cancelled;
- delivery pending/failed.

Notification delivery status must never be confused with schedule commit status.

## 16. Authorization and separation of duties

- Tenant isolation is checked on every read and write.
- The actor must have a capability for the exact schedule/event/competition/facility/assignment operation.
- A facility manager's booking authority does not automatically grant authority to cancel a competition.
- A coach's team assignment does not automatically authorize changing the event schedule.
- A proposed replacement cannot approve their own sensitive appointment where separation-of-duties rules prohibit it.
- High-impact parent cancellations, overrides and disciplinary-adjacent changes may require a second independent authorized actor under a separately approved policy.
- Revoked or expired assignments and suspended memberships must fail command-time authorization.
- Background workers do not inherit user authority; they execute only the narrow delivery action for committed outbox events.

## 17. Audit and immutable change journal

For each accepted command, retain an immutable change record containing:

- tenant ID and target resource identity;
- command ID, idempotency key reference and correlation ID;
- actor principal and authorization context/version;
- command type and controlled reason code;
- prior and resulting schedule version;
- effective time and recorded time;
- minimal before/after field delta;
- related booking and assignment IDs;
- outcome and any authorized override reference.

Separate audit facts from mutable operational state and from notification delivery attempts. A delivery retry must not create a second schedule change. An audit correction must be appended as a correction referencing the original event, never rewrite the original event.

Avoid copying full participant lists, private contact details or sensitive personal information into the journal.

## 18. Cross-system transaction strategy

When all state resides in one PostgreSQL transaction, schedule version, booking changes, assignment changes, audit and outbox insertion should commit atomically.

If an external system or provider is involved, use a durable saga/outbox workflow:

- each step has a stable operation ID;
- state transitions are explicit (pending, applied, failed, compensated, needs_review);
- retries are idempotent;
- compensation never erases history;
- the user-visible schedule state reflects incomplete dependencies;
- operators can inspect and resolve stuck workflows;
- no external notification is sent before the internal authoritative commit.

Do not use a best-effort sequence of independent API calls that can release the old venue or assignee before the new one is secured.

## 19. Required verification before implementation

1. A user from Tenant A cannot change or cancel a Tenant B schedule, event, booking or assignment.
2. A user with facility booking authority alone cannot cancel a competition or parent event.
3. A stale schedule version is rejected without overwriting the newer version.
4. Retrying the same command/idempotency key does not create duplicate state changes or outbox events.
5. Reusing an idempotency key with a different payload is rejected.
6. Two concurrent changes based on the same version cannot both commit silently.
7. Failed rescheduling preserves the old schedule and old approved booking.
8. New venue reservation is secured before old reservation release; both changes are atomic or represented by an explicit pending saga.
9. Facility, person, team, participant and equipment conflicts are rechecked for the new interval.
10. Setup/teardown buffers are applied exactly once.
11. Assignment replacement preserves old interval and creates a new traceable assignment.
12. An unconfirmed proposed replacement does not displace the current assignee.
13. Capacity reduction cannot silently remove confirmed participants.
14. Schedule cancellation does not delete events, results, participants, bookings, assignments or audit history.
15. Child cancellation does not implicitly cancel the parent event or competition.
16. Parent cancellation preview includes every affected future child schedule and reservation.
17. Completed activities and historical results cannot be erased through ordinary cancellation.
18. Reinstatement rechecks current resources and creates new reservation/assignment state where required.
19. Outbox events exist only for committed changes.
20. Failed provider delivery does not roll back the schedule change.
21. Repeated delivery attempts are deduplicated where supported and do not create duplicate schedule changes.
22. Revoked consent/contact eligibility is rechecked before sending.
23. Public notifications contain only published and approved fields.
24. Recipient lists, guardian details and private reasons are not leaked.
25. Superseded notifications are not delivered as current information.
26. Logs and provider errors contain no secrets or unnecessary personal data.
27. All material transitions are reconstructable from immutable audit history.
28. Existing event feeds, public facility availability, result publication and reports retain their documented semantics.

## 20. Decisions required before executable implementation

- Approve the canonical schedule identity and parent relationship before defining command tables.
- Confirm which schedule states and transitions are valid for each generic activity type.
- Define cancellation windows, fees/refund handling if ever applicable, and who may authorize each cancellation class.
- Define whether reinstatement is allowed and under what time window.
- Set default resource buffers and venue replacement policy.
- Define the schedule-version strategy and command idempotency retention period.
- Approve the notification channel catalogue and distinguish essential operational notices from optional reminders.
- Define consent, guardian verification, contact verification, quiet hours and retention rules.
- Choose the initial notification provider only after cost, data residency, security and free-tier constraints are evaluated; no paid provider is assumed or enabled here.
- Define outbox retention, retry limits, dead-letter operations and support ownership.
- Determine when two-person approval is mandatory.
- Reconcile the event, competition, schedule, facility booking, assignment and participant schemas with the live catalog before DDL.
- Obtain explicit product-owner approval before changing any API, schema, policy or runtime behavior.

## 21. Execution boundary

This document is an architecture contract only. It creates no migration, table, column, index, trigger, function, RPC, API, UI, outbox, notification provider, secret, RLS policy, grant, seed or production data change. It does not send messages or alter existing event/facility/assignment behavior. No tests, build, migration replay, restore, deployment or merge are claimed or authorized.
