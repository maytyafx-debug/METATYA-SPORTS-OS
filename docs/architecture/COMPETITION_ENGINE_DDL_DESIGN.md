# Competition Engine — DDL Design Specification

**Document ID:** ILAM-SOS-DB-DESIGN-001  
**Version:** 1.1-design  
**Status:** PROPOSED DDL — CORRECTED COMPOSITE-KEY DESIGN — NOT EXECUTED  
**Project:** سامانه مدیریت ورزشی هیئت استان ایلام  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Design date:** 2026-11-23

---

## 1. Objective

Define a normalized, tenant-aware, multi-sport competition data model that extends the existing platform foundation. This is a logical DDL specification, not an executable migration. Exact SQL types, constraints, and object names must be checked against a fresh live-schema snapshot before implementation.

## 2. Existing objects to reuse

The previous read-only database inspection identified:

- `sports_tenants`
- `sports_tenant_memberships`
- `sports_members`
- `sports_athlete_profiles`
- `sports_events`
- `sports_results`

The existing active-tenant authorization function is:

`private.has_active_tenant_role(uuid, text[])`

Reuse existing member/profile identity and event/result infrastructure. Do not create a parallel athlete directory or a duplicate event/result store.

The relationship between the new competition records and existing `sports_results` must be decided before final DDL. Preferred direction: competition-specific records are linked to a competition and participant, while a clearly defined adapter or compatibility view/RPC integrates with the existing result model. Avoid dual-write ambiguity.

## 3. Approved design baseline — nine core tables

The nine tables below are the agreed core design direction. They are not yet present or created.

### 3.1 `sports_competitions`

**Purpose:** Competition-specific configuration attached to an existing event.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | Primary key |
| tenant_id | uuid | NOT NULL | Tenant ownership |
| event_id | uuid | NOT NULL | References existing event in same tenant |
| competition_code | varchar(50) | NOT NULL | Tenant-scoped unique code |
| format_code | varchar(40) | NOT NULL | Validated competition format |
| ruleset_code | varchar(80) | NOT NULL | Ruleset identifier |
| ruleset_version | integer | NOT NULL | Positive version |
| registration_opens_at | timestamptz | NULL | Registration window |
| registration_closes_at | timestamptz | NULL | Must not precede opening |
| status | text/enum | NOT NULL | Draft/open/closed/in_progress/completed/cancelled |
| configuration | jsonb | NOT NULL | Validated configuration, not untyped result data |
| created_by | uuid | NULL | Authenticated actor |
| created_at | timestamptz | NOT NULL | Default transaction timestamp |
| updated_at | timestamptz | NOT NULL | Maintained by trusted server/trigger |

**Constraints and indexes**
- PK `(id)`;
- FK `(event_id, tenant_id)` → `sports_events(id, tenant_id)`;
- UNIQUE `(id, tenant_id)` to support tenant-aware references;
- UNIQUE `(tenant_id, competition_code)`;
- CHECK ruleset version is positive;
- CHECK registration close is null or not earlier than opening;
- index `(tenant_id, status, registration_opens_at)`.

### 3.2 `sports_competition_categories`

**Purpose:** Versioned eligibility and category rules for a competition.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Parent competition |
| category_code | varchar(50) | NOT NULL | Stable code |
| label | varchar(120) | NOT NULL | Display label |
| min_age | smallint | NULL | Inclusive lower bound |
| max_age | smallint | NULL | Inclusive upper bound |
| age_as_of | date | NULL | Authoritative reference date |
| eligibility_schema_version | integer | NOT NULL | Positive version |
| eligibility_rules | jsonb | NOT NULL | Schema-validated rules |
| effective_from | date | NULL | Rule validity |
| effective_until | date | NULL | Rule validity |
| created_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK `(competition_id, tenant_id)` → competitions;
- UNIQUE `(id, tenant_id)`;
- UNIQUE `(competition_id, category_code)`;
- CHECK age bounds are nonnegative and min_age ≤ max_age;
- CHECK effective_until is null or >= effective_from;
- index `(tenant_id, competition_id)`.

Age must be computed from the authoritative member profile at the configured reference date. Do not copy date of birth into competition records. Persist the category/ruleset version used for historical decisions.

### 3.3 `sports_competition_rounds`

**Purpose:** Phases, rounds, pools, and other competition stages.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Parent competition |
| parent_round_id | uuid | NULL | Parent stage in same competition |
| round_code | varchar(50) | NOT NULL | Stable code |
| label | varchar(120) | NOT NULL | Display label |
| sequence_no | integer | NOT NULL | Positive order |
| format_code | varchar(40) | NOT NULL | Validated stage format |
| status | text/enum | NOT NULL | draft/ready/in_progress/completed/cancelled |
| created_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK `(competition_id, tenant_id)` → competitions;
- composite self-FK `(parent_round_id, competition_id, tenant_id)` → unique parent key `(id, competition_id, tenant_id)`;
- UNIQUE `(id, competition_id, tenant_id)`;
- UNIQUE `(competition_id, round_code)`;
- CHECK sequence_no > 0;
- prevent self-parenting and cycles with transactional validation;
- index `(tenant_id, competition_id, sequence_no)`.

### 3.4 `sports_competition_registrations`

**Purpose:** Applicant submissions, distinct from approved participants.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| category_id | uuid | NULL | Requested category |
| member_id | uuid | NULL | Existing member applicant |
| team_id | uuid | NULL | Optional team applicant; requires approved team model |
| submitted_by | uuid | NULL | Authenticated submitter |
| status | text/enum | NOT NULL | pending/approved/rejected/withdrawn |
| submitted_at | timestamptz | NOT NULL | Submission timestamp |
| reviewed_by | uuid | NULL | Reviewer |
| reviewed_at | timestamptz | NULL | Decision timestamp |
| decision_reason | varchar(1000) | NULL | Review reason |
| idempotency_key | varchar(128) | NOT NULL | Request de-duplication |
| created_at | timestamptz | NOT NULL | Timestamp |
| updated_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK `(competition_id, tenant_id)` → competitions;
- FK `(category_id, competition_id, tenant_id)` → category's competition-scoped unique key;
- member FK `(member_id, tenant_id)` → `sports_members(id, tenant_id)`;
- team FK only if the supporting team model is approved;
- CHECK exactly one of member_id/team_id is non-null;
- UNIQUE `(tenant_id, competition_id, idempotency_key)`;
- index `(tenant_id, competition_id, status, submitted_at)`;
- decision metadata required when status is approved/rejected;
- explicit policy required for resubmission after withdrawal.

### 3.5 `sports_competition_participants`

**Purpose:** Approved competition entries.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| registration_id | uuid | NOT NULL | Approved source registration |
| category_id | uuid | NULL | Assigned category |
| participant_code | varchar(50) | NOT NULL | Competition-scoped code |
| participation_status | text/enum | NOT NULL | confirmed/withdrawn/disqualified/completed |
| check_in_status | text/enum | NOT NULL | pending/checked_in/no_show |
| approved_at | timestamptz | NOT NULL | Approval timestamp |
| created_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK registration is scoped to the same competition and tenant;
- UNIQUE `(registration_id)` if a registration can create only one participant;
- UNIQUE `(competition_id, participant_code)`;
- FK category is scoped to same competition and tenant;
- participant creation only after an approved registration, enforced transactionally;
- index `(tenant_id, competition_id, participation_status)`.

### 3.6 `sports_competition_schedule`

**Purpose:** Scheduled units such as sessions, heats, matches, or stations.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| round_id | uuid | NULL | Competition round |
| facility_id | uuid | NULL | FK deferred until facility schema verified |
| schedule_code | varchar(50) | NOT NULL | Competition-scoped code |
| starts_at | timestamptz | NOT NULL | Start |
| ends_at | timestamptz | NOT NULL | End |
| timezone_name | varchar(64) | NOT NULL | IANA timezone |
| capacity | integer | NULL | Positive when set |
| status | text/enum | NOT NULL | draft/published/in_progress/completed/cancelled |
| notes | varchar(1000) | NULL | Non-sensitive operational note |
| created_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK competition and round must share tenant and competition;
- CHECK ends_at > starts_at;
- CHECK capacity is null or > 0;
- UNIQUE `(competition_id, schedule_code)`;
- index `(tenant_id, competition_id, starts_at)`;
- venue/official/participant overlap prevention must be concurrency-safe;
- do not add a facility FK until the live facility key is confirmed.

### 3.7 `sports_competition_officials`

**Purpose:** Assign verified officials to competitions and/or schedule units.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| schedule_id | uuid | NULL | Optional scheduled unit |
| official_member_id | uuid | NULL | Existing member identity |
| official_user_id | uuid | NULL | Auth user identity, if selected |
| assignment_role | varchar(40) | NOT NULL | Validated role code |
| status | text/enum | NOT NULL | proposed/confirmed/declined/released |
| assigned_by | uuid | NULL | Actor |
| confirmed_at | timestamptz | NULL | Confirmation |
| created_at | timestamptz | NOT NULL | Timestamp |

**Constraints and indexes**
- FK competition/schedule tenant and competition scoped;
- exactly one canonical official identity is required;
- identity must be verified and authorized for the assigned role;
- prevent duplicate or conflicting assignments;
- index `(tenant_id, competition_id, status)` and `(tenant_id, schedule_id)`.

Final identity policy must be chosen before DDL: member-only, user-only, or a rigorously constrained dual reference.

### 3.8 `sports_competition_records`

**Purpose:** Typed, validated performance and result metrics.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| participant_id | uuid | NOT NULL | Approved participant |
| schedule_id | uuid | NULL | Scheduled unit |
| round_id | uuid | NULL | Stage |
| metric_code | varchar(60) | NOT NULL | Versioned metric |
| metric_value | numeric(20,6) | NULL | Typed measured value |
| unit_code | varchar(24) | NULL | Unit |
| score_value | numeric(20,6) | NULL | Normalized score |
| rank_value | integer | NULL | Positive rank |
| attempt_no | smallint | NULL | Positive attempt |
| outcome_code | varchar(40) | NULL | Validated outcome |
| approval_status | text/enum | NOT NULL | draft/submitted/approved/rejected/void |
| schema_version | integer | NOT NULL | Metric schema version |
| version_no | integer | NOT NULL | Optimistic concurrency |
| details | jsonb | NOT NULL | Supplemental validated metadata |
| recorded_by | uuid | NULL | Actor |
| recorded_at | timestamptz | NOT NULL | Timestamp |
| approved_by | uuid | NULL | Reviewer |
| approved_at | timestamptz | NULL | Approval timestamp |

**Constraints and indexes**
- participant, schedule, and round references must match competition and tenant;
- CHECK rank_value is null or > 0;
- CHECK attempt_no is null or > 0;
- CHECK version_no and schema_version are positive;
- CHECK details is a JSON object;
- unique idempotency/submission key should be added to the command or submission layer;
- index `(tenant_id, competition_id, participant_id)`;
- index `(tenant_id, competition_id, approval_status)`;
- metric code, unit, precision, rounding, tie handling, and outcome semantics must be defined by a versioned adapter.

### 3.9 `sports_competition_result_history`

**Purpose:** Append-only record of result submission, approval, correction, and invalidation.

| Column | Proposed type | Nullability | Notes |
|---|---|---|---|
| id | uuid | NOT NULL | PK |
| tenant_id | uuid | NOT NULL | Tenant |
| competition_id | uuid | NOT NULL | Competition |
| record_id | uuid | NOT NULL | Result record |
| action_code | varchar(40) | NOT NULL | Validated event |
| before_state | jsonb | NULL | Previous snapshot |
| after_state | jsonb | NOT NULL | New snapshot |
| reason | varchar(1000) | NULL | Required for correction/rejection as policy dictates |
| actor_user_id | uuid | NULL | Authenticated actor |
| request_id | uuid | NULL | Correlation ID |
| occurred_at | timestamptz | NOT NULL | Server timestamp |

**Constraints and indexes**
- FK result, competition, and tenant must match;
- CHECK before/after values are JSON objects when present;
- index `(tenant_id, record_id, occurred_at desc)`;
- append-only: no ordinary update/delete grants;
- write history atomically in the same transaction as the result change;
- privileged maintenance is separately controlled and audited.

## 4. Supporting tables — optional extension, not part of the nine-table baseline

These three tables remain proposed and require a separate explicit design decision before inclusion.

### 4.1 `sports_teams`

- `id uuid PK`
- `tenant_id uuid NOT NULL`
- `team_code varchar(50)`
- `name varchar(160) NOT NULL`
- `status`
- `created_at, updated_at`
- tenant-scoped unique team code and `(id, tenant_id)`.

### 4.2 `sports_team_members`

- `id uuid PK`
- `tenant_id uuid NOT NULL`
- `team_id uuid NOT NULL`
- `member_id uuid NOT NULL`
- `role_code varchar(40)`
- `valid_from, valid_until`
- `status`
- composite tenant-aware FKs to teams and members;
- prevent overlapping active membership intervals where the business rule requires it.

### 4.3 `sports_competition_schedule_entries`

- `id uuid PK`
- `tenant_id uuid NOT NULL`
- `competition_id uuid NOT NULL`
- `schedule_id uuid NOT NULL`
- `participant_id uuid NOT NULL`
- `position_code varchar(30)`
- `sequence_no integer`
- `status`
- tenant/competition-aware FKs;
- unique schedule/participant and schedule/sequence constraints as applicable.

## 5. Relationship and integrity rules

1. Every tenant-owned row includes `tenant_id`.
2. Use composite FKs to enforce tenant consistency, not application checks alone.
3. Where a child points to a competition-specific parent, include `competition_id` and `tenant_id` in the FK.
4. Every parent key referenced by a composite FK must have a matching UNIQUE constraint/index in the exact column order.
5. Registration and participant are distinct entities.
6. Participant rows are created only after approval.
7. Result rows reference approved participants in the same competition.
8. Round parent references cannot cross competitions or tenants.
9. No sensitive member profile fields are duplicated into competition tables.
10. History is append-only and transactional.

## 6. Tenant security and RLS requirements

For every new tenant-owned table:

- enable RLS;
- evaluate FORCE RLS against actual service-role and backend access patterns;
- create explicit SELECT/INSERT/UPDATE/DELETE policies by role and tenant scope;
- use the existing `private.has_active_tenant_role(tenant_id, roles)` function after a fresh verification;
- never accept client-supplied tenant_id as authorization proof;
- revoke unnecessary privileges from `anon`, `PUBLIC`, and `authenticated`;
- grant only operations needed by the application;
- keep history immutable for ordinary application roles;
- review function owner, SECURITY DEFINER/INVOKER mode, fixed search_path, and EXECUTE grants.

RLS policy design must be based on the actual current role vocabulary, not assumed role names.

## 7. Transactional workflows and RPC boundaries

The following operations should be atomic server-side commands/RPCs or equivalent trusted transactions:

- submit registration with idempotency;
- approve/reject registration and create participant on approval;
- assign or change schedule slots with collision prevention;
- assign officials while preventing conflicts;
- submit result with idempotency and version checking;
- approve/reject/correct result while appending history atomically;
- issue/revoke a certificate only from an approved result.

A preflight SELECT is not sufficient for concurrency safety. Use database constraints, locks, or serialized transactional reservation logic.

## 8. API contract alignment

Suggested route family:

- `/api/sports/competitions`
- `/api/sports/competitions/[id]`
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

Server requirements:
- resolve tenant from authenticated session and active membership;
- authorize each resource and transition server-side;
- use idempotency keys for commands;
- use version_no/ETag for optimistic concurrency;
- use cursor pagination;
- validate payloads against versioned schemas;
- return stable 400/401/403/404/409/422/429/500 error codes.

The role matrix must be mapped to the current DB roles and permission helpers before routes are implemented.

## 9. Validation and test matrix

- tenant isolation for every table and route;
- cross-tenant FK rejection;
- category age boundaries and historical ruleset behavior;
- registration idempotency and duplicate handling;
- approval creates exactly one participant;
- withdrawal and reapplication policy;
- team applicant integrity if enabled;
- round parent same-competition integrity and cycle prevention;
- official identity verification and schedule conflicts;
- venue/participant/official scheduling collisions under concurrency;
- metric schema, unit, precision, and rounding validation;
- result approval and correction transitions;
- append-only history and atomic writes;
- optimistic concurrency and stale-version rejection;
- certificate eligibility and revocation;
- RLS and grant matrix;
- migration replay and upgrade from verified live baseline;
- API regression and privacy checks.

## 10. Open decisions required before executable DDL

1. Include or defer the three optional supporting tables.
2. Confirm whether a competition maps to exactly one existing event or may group multiple events.
3. Choose canonical official identity model.
4. Decide exact compatibility mapping to `sports_results`.
5. Confirm facility table/key and scheduling resource model.
6. Confirm actual role names and permission scopes.
7. Define reapplication policy after withdrawal.
8. Define supported metric schemas, units, precision, and tie rules.
9. Define whether schedule slots support multiple participants in release one.
10. Confirm certificate verification and revocation model.

## 11. DDL readiness checklist

Before converting this specification into SQL:

- [ ] fresh schema snapshot captured;
- [ ] all referenced parent unique keys verified;
- [ ] composite FK column order verified;
- [ ] exact enum/text strategy selected;
- [ ] all checks and partial unique indexes finalized;
- [ ] FK indexes finalized;
- [ ] RLS and grants reviewed per role;
- [ ] trigger/RPC security and search_path reviewed;
- [ ] concurrency strategy tested;
- [ ] migration dependency graph reconciled;
- [ ] isolated replay passed;
- [ ] schema diff and rollback/forward-fix plan reviewed;
- [ ] explicit approval received for exact migration and target.

---

**Current outcome:** This document specifies a proposed logical DDL design only. It creates no database objects and authorizes no migration execution.


---

## 18. Version 1.1 — composite-key correction and live-schema alignment

This addendum supersedes any earlier ambiguous or incomplete composite-key statements in this document. It is based on the read-only schema inspection performed on 2026-11-23.

### 18.1 Verified parent keys available in the live database

The following exact unique keys were confirmed:

- `sports_events UNIQUE (id, tenant_id)`
- `sports_members UNIQUE (id, tenant_id)`

These keys support the existing tenant-aware event and member references. The new competition model must not assume that any other proposed composite key already exists.

### 18.2 Mandatory unique keys to create on the new model

Every composite foreign-key target must have a unique constraint with the exact same ordered columns. The executable DDL must include at least:

| New table | Required unique key |
|---|---|
| `sports_competitions` | `(id, tenant_id)` |
| `sports_competition_categories` | `(id, competition_id, tenant_id)` |
| `sports_competition_rounds` | `(id, competition_id, tenant_id)` |
| `sports_competition_registrations` | `(id, competition_id, tenant_id)` |
| `sports_competition_participants` | `(id, competition_id, tenant_id)` |
| `sports_competition_schedule` | `(id, competition_id, tenant_id)` |
| `sports_competition_officials` | `(id, competition_id, tenant_id)` |
| `sports_competition_records` | `(id, competition_id, tenant_id)` |

These keys are mandatory even where each table also has a single-column UUID primary key.

### 18.3 Required composite foreign-key map

The final migration must define these relationships in the exact order shown:

- competitions `(event_id, tenant_id)` → events `(id, tenant_id)`;
- categories `(competition_id, tenant_id)` → competitions `(id, tenant_id)`;
- rounds `(competition_id, tenant_id)` → competitions `(id, tenant_id)`;
- rounds `(parent_round_id, competition_id, tenant_id)` → rounds `(id, competition_id, tenant_id)`;
- registrations `(competition_id, tenant_id)` → competitions `(id, tenant_id)`;
- registrations `(category_id, competition_id, tenant_id)` → categories `(id, competition_id, tenant_id)`;
- registrations `(member_id, tenant_id)` → members `(id, tenant_id)`;
- participants `(registration_id, competition_id, tenant_id)` → registrations `(id, competition_id, tenant_id)`;
- participants `(category_id, competition_id, tenant_id)` → categories `(id, competition_id, tenant_id)`;
- schedule `(round_id, competition_id, tenant_id)` → rounds `(id, competition_id, tenant_id)`;
- officials `(schedule_id, competition_id, tenant_id)` → schedule `(id, competition_id, tenant_id)`;
- records `(participant_id, competition_id, tenant_id)` → participants `(id, competition_id, tenant_id)`;
- records `(schedule_id, competition_id, tenant_id)` → schedule `(id, competition_id, tenant_id)`;
- records `(round_id, competition_id, tenant_id)` → rounds `(id, competition_id, tenant_id)`;
- result history `(record_id, competition_id, tenant_id)` → records `(id, competition_id, tenant_id)`.

Nullable optional references require PostgreSQL's normal MATCH SIMPLE behavior or explicit validation so that a partially populated composite key cannot bypass domain rules. All mandatory parent/child scope columns must be NOT NULL.

### 18.4 One-participant-per-registration integrity

If one approved registration creates exactly one participant, the participant table needs both:
- `UNIQUE (registration_id)` to enforce the one-to-one business rule;
- `UNIQUE (registration_id, competition_id, tenant_id)` as the exact target key for the scoped composite foreign key.

The second key is not a substitute for the first.

### 18.5 Actual authorization roles

The live membership constraint confirms these role values:

- `owner`
- `admin`
- `referee`
- `coach`
- `staff`
- `member`

Do not introduce a new `manager`, `operator`, or `supervisor` database role in this migration. Map each action to the existing vocabulary and document the permission matrix separately. A UI label may differ, but it must map to a verified role and permission.

### 18.6 Existing facility and history objects

The current live table inventory did not contain `sports_facilities` or `sports_member_history`. Therefore:
- do not create a facility FK until the facility source table is separately approved, created, and verified;
- do not assume the member-history relation exists;
- keep result history as a separate competition-specific append-only relation.

### 18.7 Result integration rule

The existing `sports_results` table stores a simpler event/member result shape. The new typed `sports_competition_records` model must not introduce uncontrolled two-way synchronization.

Before implementation, select one explicit integration contract:
1. competition records are canonical and a read-only compatibility view exposes a defined aggregate to legacy consumers; or
2. a trusted transactional adapter writes the approved aggregate to the legacy result table in the same transaction.

Do not implement both paths or permit independent writes to both stores. The exact aggregation key and policy for multiple metrics/attempts remain an open domain decision.

### 18.8 Competition-to-event cardinality

The proposed design currently attaches each competition to one existing event. Before adding a unique constraint on `(event_id, tenant_id)`, confirm whether one event may contain multiple competitions. If exactly one is required, enforce one-to-one with a tenant-scoped unique key; otherwise retain many-to-one.

### 18.9 Release-one scope decisions

The three supporting tables remain unapproved optional extensions:
- `sports_teams`
- `sports_team_members`
- `sports_competition_schedule_entries`

If team registration is deferred, remove `team_id` from the first-release registration shape and use an individual-only applicant constraint. If a scheduled unit can contain multiple participants, the schedule-entry join table is required; do not overload the schedule row with an array of participant IDs.

### 18.10 DDL readiness status after correction

- Composite-key target inventory: **DEFINED**
- Live parent unique keys for events and members: **CONFIRMED**
- Actual database role vocabulary: **CONFIRMED**
- Competition/event cardinality: **OPEN DECISION**
- Team and schedule-entry scope: **OPEN DECISION**
- Legacy result integration contract: **OPEN DECISION**
- Executable SQL and isolated replay: **NOT PREPARED**
- Live database changes: **NONE**

This addendum corrects the logical design only. It does not create SQL migrations or authorize database changes.
