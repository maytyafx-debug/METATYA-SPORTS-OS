# ILAM SPORTS OS — COMPETITION ENGINE TECHNICAL BLUEPRINT

**Document ID:** ILAM-SOS-ARCH-COMP-001  
**Version:** 1.0-draft  
**Status:** DESIGN BASELINE — NOT A DATABASE MIGRATION  
**Project:** سامانه مدیریت ورزشی هیئت استان ایلام  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Target branch:** `feat/volleyball-federation-complete-v1`  
**Last prepared:** 2026-11-23

---

## 1. Purpose and scope

This document defines the proposed shared, multi-sport competition domain for the provincial sports-management platform. It is an architecture and implementation blueprint, not executable SQL and not evidence that database objects have been created.

The design covers competition lifecycle, registrations, approved participants, categories, rounds, schedules, officials, structured results, result approvals, immutable history, athlete records, reporting, and tenant isolation.

Sport-specific scoring rules must be implemented through validated adapters/configurations. The shared core must not be coupled to one sport's terminology or scoring model.

## 2. Evidence and implementation status

| Area | Status | Evidence / limitation |
|---|---|---|
| Existing tenant-aware sports foundation | CONFIRMED in prior read-only inspection | Existing tenant, member, event, and result structures were observed |
| Existing `sports_events` and `sports_results` | CONFIRMED in prior inspection | Reuse and compatibility must be preserved |
| Existing active-tenant authorization function | CONFIRMED in prior inspection | Reuse `private.has_active_tenant_role(uuid, text[])`; do not create a duplicate |
| Nine competition-domain tables | PROPOSED | Approved as the design direction; not created |
| Three supporting tables | PROPOSED | Require separate approval before inclusion in a migration |
| Complete migration parity | NOT VERIFIED | Repository migration files and live migration history previously differed |
| Production deployment readiness | NOT VERIFIED | Repository/deployment provenance and branch divergence remain release gates |

All live-schema facts must be re-read immediately before preparing a migration. Historical inspection is not a substitute for a fresh preflight.

## 3. Architecture principles

1. **Shared core, sport-specific adapters:** common lifecycle and identity in the core; validated sport-specific metrics in adapters.
2. **Reuse existing identity:** use `sports_members` and `sports_athlete_profiles`; do not create a parallel athlete directory.
3. **Reuse existing events/results:** `sports_competitions` extends and references `sports_events`; integration with `sports_results` must be explicitly mapped before implementation.
4. **Tenant isolation by construction:** every tenant-owned row carries `tenant_id`; cross-tenant references are blocked by composite foreign keys and RLS.
5. **Server-derived tenant context:** never trust a tenant identifier supplied by the browser as the authorization source.
6. **Append-only audit history:** approved result changes create new history entries; prior history is never overwritten.
7. **Deterministic age eligibility:** calculate age against a configured reference date and a versioned rule set; do not copy date of birth into competition tables.
8. **Validated structured metrics:** JSON is supplemental metadata, not a replacement for typed, queryable result fields.
9. **Idempotent commands:** registration and result submission endpoints accept idempotency keys.
10. **Explicit authorization:** every state transition has a role, scope, actor, and audit record.

## 4. Existing foundation to preserve

The previous read-only inspection identified these existing objects:

- `sports_tenants`
- `sports_tenant_memberships`
- `sports_members`
- `sports_athlete_profiles`
- `sports_events`
- `sports_results`
- `sports_member_private`
- `sports_specialist_profile_history`

The existing authorization function is:

`private.has_active_tenant_role(p_tenant_id uuid, p_roles text[] DEFAULT NULL)`

Reuse this function after verifying its current definition, grants, and behavior. Do not recreate it under another name.

The following objects were not found in the earlier connected-database inspection and must not be treated as present without fresh verification:

- `sports_org_units`
- `sports_staff_profiles`
- `sports_staff_credentials`
- `sports_member_memberships`
- `sports_member_insurance`
- `sports_member_history`

The earlier inspection also identified eight live `sports_%` tables and eleven recorded migration versions versus seventeen migration files in the inspected branch. Reconcile this discrepancy before any schema write.

## 5. Core domain model — nine tables

The following nine tables form the approved design baseline. Exact column types, constraints, and foreign keys remain subject to live-schema preflight and migration review.

### 5.1 `sports_competitions`

Competition-specific extension of an existing event.

Expected responsibilities:
- one-to-one or explicitly constrained relationship to `sports_events`;
- tenant ownership;
- competition code and public/internal description;
- lifecycle state and registration window;
- competition format and ruleset version;
- configuration for eligibility and result validation.

Required integrity:
- unique event reference within tenant;
- composite foreign key to `sports_events(id, tenant_id)`;
- tenant-scoped uniqueness for competition code;
- controlled lifecycle transitions.

### 5.2 `sports_competition_registrations`

Stores an application to enter a competition. An application is not yet an approved participant.

Expected responsibilities:
- individual or team applicant;
- submission timestamp and submitting identity;
- review state: `pending`, `approved`, `rejected`, `withdrawn`;
- reviewer identity, decision timestamp, and reason;
- idempotency key and duplicate-submission protection.

Integrity:
- exactly one applicant target: member or team;
- all referenced objects belong to the same tenant;
- review metadata is required for a final decision;
- policy for reapplying after withdrawal must be explicitly selected.

### 5.3 `sports_competition_participants`

Represents an approved entry in a competition.

Expected responsibilities:
- reference to the approved registration;
- participant type and stable participant code;
- eligibility snapshot identifiers, not copied sensitive identity fields;
- participation state and check-in state.

Integrity:
- one approved participant per registration unless the competition rules explicitly permit otherwise;
- unique participant code per competition;
- tenant-consistent foreign keys.

### 5.4 `sports_competition_schedule`

Represents a scheduled session, heat, match, or other competition unit.

Expected responsibilities:
- competition and optional round reference;
- start/end timestamps and timezone policy;
- venue/facility reference when a verified facility model exists;
- status and publication state;
- capacity and scheduling metadata.

Integrity:
- end time must be later than start time;
- tenant-consistent references;
- collision checks for venue, officials, and participants;
- concurrency-safe reservation of schedule resources.

A facility foreign key must not be invented until the actual facility table and key are verified.

### 5.5 `sports_competition_officials`

Assigns verified officials to a competition or scheduled unit.

Expected responsibilities:
- competition and optional schedule reference;
- official member or verified system user identity;
- role/assignment type;
- assignment status and confirmation timestamps.

Identity rule:
- choose one canonical identity model or enforce an unambiguous exactly-one-of constraint;
- do not accept a free-form user-supplied identity as proof of authority;
- prevent duplicate conflicting assignments.

### 5.6 `sports_competition_rounds`

Models stages, rounds, groups, or phases.

Expected responsibilities:
- competition reference;
- parent round reference where hierarchical formats are supported;
- stable round code, order, and format;
- lifecycle state.

Integrity:
- composite tenant and competition-aware self-reference;
- a parent round must belong to the same competition;
- prevent cycles and invalid parent-child structures through transactional validation.

### 5.7 `sports_competition_records`

Stores structured performance and result records.

Suggested typed fields:
- competition, participant, schedule, and round references;
- `metric_code`, `metric_value`, `unit_code`;
- `score_value`, `rank_value`, `attempt_no`;
- outcome and approval state;
- `schema_version` and `version_no`;
- supplemental `details jsonb`.

Rules:
- validate metric codes and units against a versioned sport-specific schema;
- do not rely on unvalidated JSON for primary scoring values;
- support time-, score-, rank-, and record-based outcomes;
- define precision, rounding, tie handling, and disqualification semantics per ruleset;
- prevent a result from referencing a participant in another competition.

### 5.8 `sports_competition_categories`

Defines competition eligibility categories.

Expected responsibilities:
- category code and display label;
- minimum/maximum age or other rule-defined eligibility bounds;
- reference date for age calculation;
- effective-from/effective-to dates;
- ruleset version and validation configuration.

Rules:
- age is computed from the authoritative member profile at the configured reference date;
- boundary tests must cover the day before, exact boundary, and day after;
- historical competitions retain the ruleset version used at the time;
- avoid copying date of birth into this table.

### 5.9 `sports_competition_result_history`

Immutable audit trail for result creation, review, correction, and invalidation.

Expected responsibilities:
- result identifier and tenant;
- action type and actor;
- before/after snapshots or normalized change payload;
- reason, request/correlation identifier, and timestamp.

Rules:
- append-only behavior;
- no update/delete path for ordinary application roles;
- every accepted result change writes history in the same transaction;
- privileged maintenance is separately controlled and audited.

## 6. Supporting tables — proposed, not yet approved

These three tables are recommended but remain outside the nine-table approved baseline until separately authorized.

### 6.1 `sports_teams`

Shared identity for teams across sports and competitions.

### 6.2 `sports_team_members`

Time-bounded membership relationship between existing members and teams, with role and status.

### 6.3 `sports_competition_schedule_entries`

Join table linking multiple participants to one scheduled unit, with lane/side/order or equivalent position metadata.

These tables should be included only if the product requirements confirm team identity, team membership, and multi-participant schedule slots are needed in the first release.

## 7. Relationship overview

Conceptual relationships:

- tenant → competitions;
- existing event → competition extension;
- competition → categories, registrations, rounds, schedule, officials, participants, records;
- registration → zero or one approved participant;
- existing member profile → registration/participant identity;
- team → team membership → team registration (only after supporting tables are approved);
- schedule → schedule entries → participants (only after supporting table is approved);
- result record → append-only result history.

All tenant-owned relationships must be tenant-consistent. Composite foreign keys should be used wherever the referenced table exposes a tenant-scoped unique key.

## 8. Registration and participant lifecycle

Suggested lifecycle:

1. applicant submits registration;
2. server validates competition window, eligibility, duplicate state, and tenant scope;
3. registration enters `pending`;
4. authorized reviewer approves or rejects with an auditable decision;
5. approval creates the participant record transactionally;
6. participant is scheduled and checked in;
7. withdrawal/cancellation follows a defined state transition and preserves history.

A pending or rejected application must never be treated as an approved participant.

## 9. Result lifecycle and concurrency

Suggested lifecycle:

1. authorized operator submits a typed result with idempotency key;
2. server validates participant, competition, schedule, category, and ruleset;
3. result enters the configured review state;
4. authorized reviewer approves, rejects, or requests correction;
5. accepted changes append a history row in the same transaction;
6. optimistic concurrency uses `version_no` or an equivalent ETag;
7. public certificates/reports are generated only from approved results.

Use transaction-level safeguards for duplicate submissions and competing approvals. A client-side check alone cannot prevent race conditions.

## 10. Security and tenant isolation

Mandatory controls:

- RLS enabled on all new tenant-owned tables;
- evaluate FORCE RLS consistently with the actual application/service-role access model;
- policies call the existing active-tenant role function after re-verification;
- least-privilege grants for `anon`, `authenticated`, and `service_role`;
- no client-supplied tenant identifier as authorization evidence;
- server-side authorization on every read and write route;
- composite foreign keys prevent cross-tenant references;
- append-only result history;
- audit actor, timestamp, request ID, and reason for privileged transitions;
- review every `SECURITY DEFINER` function body, owner, grants, and fixed `search_path`;
- sensitive personal data remains in existing protected profile/private structures;
- no date of birth, phone, or other sensitive profile fields duplicated into competition tables.

Previously identified security review items remain open until freshly verified: function ACL/body review, RLS policy coverage, FORCE RLS alignment, and missing foreign-key indexes.

## 11. API contract proposal

Suggested route family:

- `GET/POST /api/sports/competitions`
- `GET/PATCH /api/sports/competitions/[id]`
- `/categories`
- `/registrations`
- `/registrations/[registrationId]/decision`
- `/participants`
- `/rounds`
- `/schedule`
- `/officials`
- `/records`
- `/records/[recordId]/decision`
- `/records/[recordId]/history`

API requirements:
- resolve tenant from authenticated server session and active membership;
- validate role and scope at the server boundary;
- use idempotency keys for submission commands;
- use optimistic concurrency for mutable records;
- cursor-based pagination for collections;
- validate request bodies with versioned schemas;
- return stable error codes.

Suggested HTTP semantics:
- `400`: malformed request;
- `401`: unauthenticated;
- `403`: authenticated but not authorized;
- `404`: absent or not visible within tenant scope;
- `409`: conflict, duplicate, stale version, or schedule collision;
- `422`: structurally valid but domain-invalid data;
- `429`: rate limit;
- `500`: unexpected server error with a correlation ID.

The proposed role matrix (owner/admin/staff/referee/coach/member) must be mapped to actual database roles and existing permission helpers before implementation.

## 12. Scheduling engine requirements

The scheduling engine must validate:
- participant overlap;
- official overlap;
- venue/resource overlap;
- capacity;
- setup and buffer intervals;
- timezone and daylight-saving behavior where applicable;
- competition-specific constraints.

Collision detection must be transaction-safe. If the database supports exclusion constraints for the chosen resource/time representation, evaluate them; otherwise use a serialized reservation strategy. Do not claim collision prevention based only on a preflight SELECT.

## 13. Athlete record, analytics, and certificates

The athlete record should aggregate, without duplicating identity:
- approved competition participation;
- verified results and rankings;
- history of approved corrections;
- category/ruleset context;
- progress indicators with transparent calculation definitions.

Analytics should support:
- participation by tenant, county/district, club, category, and period;
- competition volume and completion;
- approved result trends;
- data-quality and approval-latency metrics.

Digital certificates must be issued only for approved results and include a verifiable identifier, issuer, issue timestamp, ruleset/result version, and revocation/withdrawal status.

## 14. Migration and release gates

No migration has been executed as part of this document.

Required sequence before any database write:

1. Re-read live schema, constraints, indexes, RLS, policies, grants, and function definitions using read-only queries.
2. Reconcile all repository migration files with `supabase_migrations.schema_migrations`.
3. Determine migration order from timestamps and dependency graph, not filename prefixes alone.
4. Verify existing `sports_events`, `sports_results`, members, profiles, tenant keys, and authorization helper.
5. Decide whether the three supporting tables are in or out of release one.
6. Finalize column types, composite keys, uniqueness, check constraints, indexes, policies, grants, triggers, and transactional RPCs.
7. Prepare a draft migration locally; do not execute against the connected live database.
8. Replay migrations in an isolated test database and run automated tests.
9. Produce a read-only schema diff and rollback plan.
10. Obtain explicit approval for the exact migration and target environment.
11. Only then execute the approved migration and perform read-back verification.
12. Reconcile repository branches and deployment provenance before production release.

No GitHub deployment, Supabase migration, or Netlify deployment is implied by this blueprint.

## 15. Acceptance test matrix

- tenant isolation across every table and API route;
- role and scope authorization matrix;
- registration idempotency and duplicate handling;
- registration approval/rejection/withdrawal transitions;
- participant creation only after approval;
- age-category boundaries and historical ruleset behavior;
- composite foreign-key tenant integrity;
- schedule collisions under concurrent requests;
- official assignment conflicts;
- result metric validation and unit precision;
- result approval/rejection/correction workflow;
- immutable history and atomic result-history writes;
- optimistic concurrency and stale-version rejection;
- API pagination and stable error semantics;
- privacy and sensitive-field non-duplication;
- migration replay from an empty test database;
- upgrade from the verified current schema;
- rollback rehearsal and post-migration read-back;
- regression tests for existing sports operations.

## 16. Open decisions

The following decisions must be resolved before final DDL:

1. Whether the three supporting tables are included in release one.
2. Whether a team can register directly, or only through an authorized team representative.
3. Reapplication policy after withdrawal.
4. Canonical identity model for officials.
5. Exact relationship between new competition records and existing `sports_results`.
6. Whether a competition may contain multiple events or each competition extends exactly one event.
7. Facility/resource source table and collision policy.
8. Final role matrix mapped to actual roles.
9. Ruleset schema and supported metric types per sport.
10. Certificate issuer, verification endpoint, and revocation policy.

## 17. Change control

This document is a versioned architecture baseline. Any change to tenant boundaries, identity ownership, result semantics, role permissions, or audit immutability requires explicit review.

**Current outcome:** blueprint committed to the repository only. No database objects, API routes, frontend components, migrations, or deployments were changed by this document.
