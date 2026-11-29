# Shared Sports Scheduling, Capacity and Resource Allocation Contract

**Date:** 2026-11-29  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 (Draft; open; not merged)  
**Status:** Architecture contract / documentation only — not executable DDL  
**Scope:** Shared multi-sport scheduling, facility capacity, staff allocation and operational resource coordination

## 1. Decision summary

The platform must use one coherent scheduling model while preserving the existing domain boundaries:

1. `sports_events` remains the canonical dated, tenant-owned event and public publication identity.
2. `sports_competitions` remains the proposed optional competition configuration attached to an event or standalone; it is not a replacement for an event.
3. The proposed `sports_competition_schedule` is a competition-specific schedule design, not an implemented live table. Before its DDL is approved, its role must be reconciled with the broader shared scheduling contract in this document.
4. `sports_facilities`, `sports_facility_bookings`, `sports_facility_hours`, and `sports_facility_blocks` are existing feature-branch facilities and physical reservation concepts. They remain the source of truth for facility inventory, facility booking decisions, operating hours and closures.
5. A schedule entry describes *when an activity is planned to occur*. A facility booking describes *which physical facility is reserved over what protected interval*. Neither should silently impersonate the other.
6. Team, competition and match assignments remain resource-scoped authorization grants under the existing assignment contracts. Scheduling a person is not itself proof of permission to act as a coach, official, manager or reviewer.
7. Equipment and other consumable/shared assets require typed inventory and reservation contracts of their own. Do not add a generic polymorphic resource table with unconstrained `resource_type/resource_id` references.

No table, migration, index, trigger, RPC, route, UI, RLS policy, grant, seed, or production data is created or changed by this document.

## 2. Source inspection and current implementation boundary

The following source files and design documents were read from the PR branch:

- `docs/PUBLIC_FACILITY_BOOKING_CONTRACT.md`
- `supabase/migrations/20261125093740_sports_facility_booking_and_reporting.sql`
- `supabase/migrations/20261125093927_sports_facility_hours_and_blocks.sql`
- `app/api/sports/facilities/route.ts`
- `app/api/sports/facility-bookings/route.ts`
- `app/api/sports/facility-calendar/route.ts`
- `app/api/sports/events/route.ts`
- `lib/tenancy/assignment-authorization.ts`
- `docs/TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md`
- `docs/SHARED_SPORTS_ASSIGNMENT_TEMPORAL_INTEGRITY_DELEGATION_AND_CONFLICT_CONTRACT_2026-11-29.md`
- `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md`
- `docs/EVENT_COMPETITION_RESULT_CONTRACT_RECONCILIATION_2026-11-28.md`

### 2.1 Existing facility and booking capabilities

The branch migrations define:

- `sports_facilities`: tenant-scoped facility inventory with name, facility type, address, optional capacity, active/inactive/maintenance status, and a composite unique key `(id, tenant_id)`.
- `sports_facility_bookings`: tenant-scoped facility reservation requests with requester, title/purpose, start/end instants, optional attendee count, pending/approved/rejected/cancelled status, decision metadata, and a composite facility/tenant foreign key.
- An approval trigger that takes a transaction-scoped advisory lock keyed by facility, checks overlapping approved bookings using half-open `[)` timestamp ranges, and verifies that the facility is active.
- Weekly opening hours in the facility's IANA timezone.
- Maintenance, closure and private-event blocks, with an audit table and a guard against overlapping approved facility bookings.
- A facility calendar API for managers and a public availability surface that exposes busy intervals without applicant identity or internal booking details.
- Anonymous facility inquiries are stored separately from operational bookings. An inquiry accepted for follow-up is not a confirmed reservation.

These are physical-facility features. They are not a general human/equipment scheduler.

### 2.2 Existing gaps and limits

The source inspection shows important boundaries:

- `sports_events.location` is free text; the event API does not bind an event to a canonical facility ID.
- `sports_competition_schedule` is only a proposed table in the competition DDL design. It is not an implemented live schedule entity.
- The proposed schedule row has a nullable `facility_id`, but the design itself defers its FK until the facility schema is verified. It does not yet define a booking linkage or a full resource-allocation lifecycle.
- Facility bookings currently have no schedule-entry reference. They can be created independently of an event or competition.
- The booking API validates that an attendee count is a positive integer, but the inspected operational booking approval trigger does not itself compare that count with facility capacity. Public inquiry intake has a separate capacity check. Do not assume the public inquiry validation automatically protects internal operational approvals.
- Existing facility overlap protection is specific to a facility and approved reservation. It does not protect the same coach, staff member, official, team or equipment item from being scheduled in two places at once.
- Facility reservation intervals currently have no explicit setup/cleanup buffer fields. The interval itself is the protected reservation window.
- Existing assignment authorization supports exact team, competition and match scopes; it does not yet include a schedule scope. Its pure evaluator does not replace DB/RLS enforcement or prove that assignments came from authoritative database reads.
- The event API records a date/time and a free-text location. It is not a substitute for competition session scheduling or a resource reservation.

These are source/design findings, not claims that the branch code has passed runtime tests or that the migrations exist in the live database.

## 3. Canonical concepts and ownership

| Concept | Meaning | Canonical source |
|---|---|---|
| Event | Dated operational/public container for an organization activity | Existing `sports_events` |
| Competition | Rules, registration and participant lifecycle optionally associated with an event | Proposed `sports_competitions` |
| Schedule entry | A planned session/unit with a real start/end, lifecycle and optional parent event/competition | Shared schedule contract; schema decision pending |
| Facility | Physical venue, hall, field, court, room or pool | Existing `sports_facilities` |
| Facility booking | Reservation request/decision that blocks a facility for a time interval | Existing `sports_facility_bookings` |
| Facility block | Maintenance, closure or internal blocked interval | Existing `sports_facility_blocks` |
| Team assignment | Authorization and operational responsibility for a specific team | Existing assignment contract; implementation pending |
| Competition assignment | Authorization and operational responsibility for a specific competition | Existing assignment contract; implementation pending |
| Match official | A person appointed to a specific match and duty | Separate source-specific contract until shared model is approved |
| Equipment item | Trackable physical asset with availability and condition | Future typed equipment inventory contract |
| Capacity | A limit for a specific schedule, facility or asset, with its own counting rule | Resource-specific policy; not one global number |

A schedule entry is not a booking. A facility booking is not proof that a competition session exists. An event's free-text location is not a facility foreign key. A team assignment does not automatically grant facility approval authority.

## 4. Shared scheduling model direction

### 4.1 One schedule-entry identity

Before executable DDL is written, replace the competition-only assumption in the proposed schedule design with a product-level decision for one reusable schedule-entry identity that can represent:

- a general organization event session;
- a competition session or round;
- a team training session;
- a match/fixture when the sport extension defines match semantics;
- a course, meeting or operational session when the product requires it.

The logical schedule entry should carry:

- immutable ID and `tenant_id`;
- a validated parent reference to an event, competition, or both only when their relationship is consistent;
- a stable schedule code within its chosen parent;
- a controlled unit type (generic core vocabulary, with sport-specific values in extensions);
- `starts_at` and `ends_at` as timezone-aware instants;
- an IANA timezone name for local display and calendar rules;
- lifecycle status such as draft, published, in_progress, completed or cancelled;
- optional positive participant capacity;
- optional preparation and teardown duration;
- version/updated-at metadata for optimistic concurrency;
- actor and audit provenance for material changes.

The schema must enforce that a schedule entry has a valid parent and that all parent references belong to the same tenant. If both event and competition are present, the competition's event relationship must agree with the supplied event. Do not infer or silently create a parent event.

### 4.2 Compatibility with `sports_competition_schedule`

The existing `sports_competition_schedule` design is proposed, not live. It must not be implemented independently as a second schedule source beside a new generic schedule table.

Before DDL, choose exactly one of these approaches and document it in a versioned architecture decision:

- **Preferred:** make the shared schedule-entry identity canonical and model competition membership as a typed relation/extension with a tenant-safe FK; or
- retain `sports_competition_schedule` as the canonical schedule identity only if the product explicitly accepts that non-competition events and training sessions need separate, clearly bounded schedule models.

Do not implement both alternatives. The preferred direction avoids separate calendar engines and duplicate conflict logic, but the exact table shape, parent cardinality and migration path require product-owner approval and fresh live-schema reconciliation.

### 4.3 Event and competition lifecycle separation

- Event lifecycle/publication remains governed by the existing event contract.
- Competition registration and participant lifecycle remain governed by the competition contracts.
- Schedule publication is distinct from event publication and competition registration.
- A published schedule entry must not automatically publish private participant lists, staff identities, booking purposes or internal notes.
- Cancelling an event or competition must not erase schedule history or facility booking audit. It must trigger an explicit, auditable cancellation/release workflow for linked future reservations.
- A schedule entry cannot become completed merely because its facility booking interval elapsed.

## 5. Facility reservation integration

### 5.1 Preserve the existing booking system

Do not create `sports_schedule_bookings` or another parallel facility booking table.

The existing `sports_facility_bookings` remains the authoritative reservation record for a physical facility, including requests that originate outside competitions. A future schedule integration should add a typed, tenant-safe link between a schedule entry and its facility booking(s), or a rigorously constrained nullable schedule reference if the cardinality is confirmed. The link must preserve the existing independent public inquiry flow and must not turn an inquiry into an approval.

A schedule may need more than one physical resource (for example, separate rooms or spaces); the final relation must support the approved cardinality without duplicating the reservation record. A facility booking must not be linked to a schedule in another tenant.

### 5.2 Actual activity time versus protected reservation time

Use two distinct intervals:

- **Activity interval:** the actual scheduled start/end shown to participants.
- **Reservation interval:** the interval during which the physical facility is unavailable to others.

The reservation interval must include configured preparation and teardown buffers. If a schedule has activity `[S,E)`, setup buffer `B_s` and teardown buffer `B_t`, the protected reservation window is `[S-B_s, E+B_t)`.

Store or derive these values consistently; do not apply the buffer twice in both the schedule and booking. The existing facility booking's `starts_at/ends_at` remain the interval used by its overlap guard. The UI must clearly distinguish activity time from venue access/reservation time.

### 5.3 Facility eligibility and capacity

Before a facility booking can be approved:

- facility and tenant must match;
- facility status must permit use;
- the reservation interval must not overlap another approved booking or active block;
- configured opening hours and local timezone rules must be satisfied;
- attendee count must not exceed facility capacity when capacity is known;
- missing capacity must mean “not configured”, not unlimited by silent assumption; approval policy must explicitly decide whether that is allowed;
- the schedule's own capacity must not exceed any applicable facility capacity unless a separately authorized and audited exception policy exists.

Capacity checks must run in the authoritative approval transaction, not only in browser validation or public inquiry intake.

## 6. Human assignment and conflict prevention

### 6.1 Identity and authority

Use authenticated `user_id` as the security principal. A domain `member_id` is a sports profile and must not authenticate or impersonate a user.

A schedule participant, team representative, coach, staff member or official must be connected through a typed and tenant-scoped relation. A person's display name in a calendar is not an authorization grant.

The existing team/competition assignment contracts remain authoritative for their exact resource scopes. No implicit inheritance is introduced:

- team assignment does not authorize competition management;
- competition assignment does not authorize every team or match;
- a schedule assignment does not automatically authorize parent event publication or facility approval;
- match-official duties remain match-specific and separate until the shared match-official contract is approved.

If schedule-specific assignment is needed, add a separately reviewed schedule scope and controlled duty catalogue to the assignment architecture. Do not extend the current evaluator by accepting arbitrary client-supplied role/capability values.

### 6.2 Person conflict rule

For every schedule entry, the system must prevent an active person from holding overlapping confirmed operational commitments that are incompatible under policy. The conflict key must include tenant, authenticated principal, effective interval, and the relevant duty/commitment class.

At minimum, check:

- one coach or staff member assigned to overlapping sessions;
- one official assigned to overlapping matches or sessions;
- one person assigned in incompatible roles on the same session;
- assignment validity and tenant membership at the scheduled instant;
- required rest/travel/transition buffers where policy defines them.

A person's separate, non-conflicting duties may coexist only when explicitly allowed by the controlled duty catalogue. Multiple roles do not create an unrestricted privilege union. Conflict-of-interest and separation-of-duties checks from the competition authorization contract continue to apply.

### 6.3 Team and participant conflict rule

A team or participant cannot be committed to overlapping schedule entries when the applicable sport/session policy marks the commitments mutually exclusive. The core should provide the conflict framework and time-window checks; sport extensions define roster composition, match duration, substitutions, round progression and other discipline-specific rules.

A schedule's capacity is counted against the canonical approved participant/roster identities, not raw registration requests. Pending, rejected, withdrawn and disqualified entries must not be counted as confirmed attendance unless a separately versioned business rule says otherwise.

## 7. Equipment and other shared assets

Physical equipment must not be represented as a facility or a person.

If equipment scheduling is brought into scope, it requires its own typed model with:

- tenant-owned asset identity and category;
- status, condition and maintenance/retirement lifecycle;
- optional quantity/stock semantics for fungible items;
- reservation interval and required buffer;
- schedule relation and responsible custodian;
- availability and concurrent allocation checks;
- handover/return audit where custody matters.

For individually tracked assets, the same asset cannot have overlapping confirmed reservations. For quantity-based stock, the sum of concurrent reservations must not exceed available quantity. A single generic polymorphic resource table is not acceptable unless every resource reference is backed by a validated typed FK structure; the default is separate typed relations.

## 8. Reservation and schedule lifecycle

Keep the existing facility booking states distinct from schedule states.

**Facility booking:** pending → approved / rejected / cancelled. A requester's cancellation and an administrator's rejection are distinct audit events even if the stored terminal status is shared; the audit record must preserve actor and reason.

**Schedule entry:** draft → published → in_progress → completed, with cancelled as a terminal operational outcome. Corrections must preserve prior versions or append immutable audit events.

Required rules:

1. Pending bookings do not block the public calendar as confirmed availability, but they must be visible to authorized internal reviewers.
2. Only approved bookings block the physical facility.
3. A schedule entry must not be publicly represented as venue-confirmed until all required facility reservations are approved.
4. Rejection of a facility booking does not delete the schedule entry; it returns the schedule to a venue-unconfirmed planning state or requires an explicit reschedule.
5. Cancelling a schedule must trigger explicit release/cancellation of future linked bookings and assignments; historical records remain.
6. A completed or historical booking is not silently reopened or rewritten. Corrections require a reason and audit event.
7. Rebooking or rescheduling creates a traceable change, retaining the original time, resource, actor and decision provenance.
8. Notifications are emitted only after the authoritative transaction commits; failed or rolled-back changes must not send success notifications.

## 9. Concurrency, interval and capacity enforcement

The existing facility booking trigger uses a transaction-scoped advisory lock for the facility and half-open `[)` overlap comparison. This is a useful existing pattern for physical facility reservation. It does not solve person, team, participant, equipment or schedule-capacity conflicts.

Before implementation, choose and prove a database-level concurrency strategy for every scarce resource type. A preflight API SELECT followed by an INSERT is insufficient.

Required properties:

- use half-open intervals `[start,end)`; adjacent reservations that meet exactly at the boundary are allowed;
- normalize timestamps to `timestamptz`; retain IANA timezone for local schedules and opening-hours interpretation;
- serialize competing allocations for the same resource, or use a verified exclusion/constraint strategy;
- all competing writes for the same resource must use the same lock namespace and deterministic lock ordering when multiple resources are allocated together;
- multi-resource allocation must be atomic: either every required resource is reserved or none is;
- lock ordering must be deterministic to avoid deadlocks;
- concurrent capacity updates must not oversubscribe a session or asset pool;
- changing an approved reservation's time/resource/status must re-run all relevant conflict checks;
- tenant identity must be included in every authoritative query and FK; UUID uniqueness does not replace tenant authorization;
- lock-key design must be reviewed for collisions and stable cross-table coordination;
- use idempotency keys for retried create/approve/reschedule commands;
- return a conflict response (for example HTTP 409) without leaking another tenant's booking or identity details.

The final mechanism may use exclusion constraints, transaction-scoped advisory locks, row locks, or a combination. It must be verified against the actual PostgreSQL 17 catalog, extension availability, migration replay and concurrency tests. Do not assume that an existing facility trigger automatically protects new schedule or assignment tables.

## 10. Overrides and exception handling

Overrides are exceptional administrative decisions, not a bypass of the conflict system.

A permitted override must include:

- a dedicated capability granted to an authorized tenant principal;
- a controlled override reason code and human-readable rationale;
- the conflicting resource and interval;
- actor identity and timestamp;
- before/after state and correlation ID;
- independent approval for high-impact exceptions when policy requires two-person control;
- visible warning to affected operational managers.

No override may bypass tenant isolation, authentication, audit integrity, facility inactive/maintenance status, or legally required safety limits. An override must never delete or conceal the original conflicting reservation.

## 11. Privacy and public calendar contract

Public calendar output may expose only the minimum approved fields needed to communicate availability and published schedule information.

Never expose by default:

- requester, participant, coach or official identity;
- private contact data;
- booking title, purpose or decision note;
- private facility blocks' reasons;
- unpublished schedule notes;
- internal assignment capabilities or audit details.

Public facility availability remains a busy/free informational snapshot, not a promise that a slot will still be available at submission time. Final availability is rechecked in the transaction that approves the booking. Public schedule publication is a separate decision from facility publication and participant consent.

## 12. Audit and history

Append-only or otherwise tamper-evident audit must cover:

- schedule creation, publication, time changes, cancellation and completion;
- facility booking request, approval, rejection, cancellation and reschedule;
- resource link creation/removal;
- person/team/participant assignment and release;
- capacity changes and authorized overrides;
- concurrency conflict outcome where needed for operational diagnostics.

Each event should identify tenant, actor, affected record, event type, effective time, recorded time, reason/correlation ID and a minimal before/after representation. Do not copy sensitive personal data into audit payloads. Historical queries must answer who/what was assigned or reserved at a particular time, not merely show current state.

## 13. Sport extensions and adapters

The shared core owns tenant identity, event/schedule identity, timestamps, capacity primitives, resource reservation workflow, conflict enforcement, audit, authorization hooks and privacy.

Sport-specific extensions own:

- match/fixture structure and sport rules;
- roster and substitution rules;
- round/heat/stage semantics;
- official eligibility and duty definitions;
- participant counting rules when they differ by sport;
- schedule generation algorithms and sport-specific transition constraints.

Extensions must reference shared IDs and must not create competing tenant, event, facility, booking, calendar or generic schedule identities. Adapters to public feeds and reports must be explicit, versioned and avoid duplicate event cards or double-counted sessions.

## 14. Required verification before implementation

1. Tenant A cannot read, reserve, link, approve, cancel or infer Tenant B resources.
2. A schedule cannot link a facility booking from another tenant.
3. An event and competition parent combination must be internally consistent.
4. An event can remain valid without a competition or schedule entry.
5. A competition session uses the canonical schedule identity exactly once.
6. A facility booking without a schedule link remains supported.
7. Public facility inquiry acceptance does not create an approved booking.
8. Two concurrent approvals for the same facility and overlapping intervals cannot both succeed.
9. Two concurrent blocks/reservations cannot create a facility conflict.
10. Adjacent half-open intervals are accepted; true overlaps are rejected.
11. Setup/teardown buffers are applied exactly once.
12. Internal booking approval enforces facility capacity, not just public inquiry intake.
13. Inactive/maintenance facilities cannot receive new approvals.
14. Opening-hours and IANA timezone boundaries are enforced correctly, including daylight-saving transitions where applicable.
15. One coach/official cannot receive incompatible overlapping commitments.
16. Team/participant overlap checks use canonical confirmed identities, not pending applications.
17. Concurrent schedule-capacity allocations cannot exceed the limit.
18. Multi-resource allocation is all-or-nothing and uses deterministic lock ordering.
19. Revoke, membership suspension and assignment expiry block future actions at command time.
20. Schedule/booking cancellation releases future commitments without deleting history.
21. Override requires capability, reason, audit and independent approval where configured.
22. Public calendar omits all requester, participant, staff and internal booking details.
23. Reschedule and retry operations are idempotent and retain before/after history.
24. Existing event, result, publication, public feed and reporting contracts remain compatible.

## 15. Decisions required before executable design

- Confirm the preferred canonical shared schedule identity and whether it supersedes the proposed competition-only schedule table design.
- Confirm parent cardinality for event, competition and schedule entries.
- Confirm whether one schedule entry may reserve multiple facilities and the exact booking-link cardinality.
- Define default setup/teardown buffers by resource type.
- Decide whether unknown facility capacity blocks approval or requires a documented exception.
- Define schedule capacity counting rules and participant/team exclusivity.
- Approve the schedule-scoped assignment duties and their relation to team/competition/match assignments.
- Define the initial equipment scope (tracked assets, quantity stock, or defer).
- Define override capabilities, approval separation and exception limits.
- Select the PostgreSQL 17 concurrency mechanism after catalog/extension inspection and isolated race testing.
- Reconcile every existing API, UI, RPC, migration, RLS policy, public calendar and reporting consumer before DDL.
- Obtain explicit product-owner approval before any schema or runtime implementation.

## 16. Execution boundary

This is a documentation-only architecture contract. It creates no database object, migration, index, constraint, trigger, helper, RPC, API, UI, RLS policy, grant, backfill or production write. It does not alter existing facility booking behavior, assignment code, event identity or competition design files. No tests, build, migration replay, restore, deployment or merge are claimed or authorized.
