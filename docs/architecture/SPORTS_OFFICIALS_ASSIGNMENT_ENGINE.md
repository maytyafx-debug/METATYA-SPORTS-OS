# Shared Sports Officials & Assignment Engine — v1

**Status:** Architecture baseline on an isolated feature branch. This document is not an executable migration and does not claim the module is operational.

## 1. Objective

Provide one reusable, tenant-scoped engine for appointing referees and other authorized match/event officials across every sport in METATYA SPORTS OS.

The engine owns the shared lifecycle and security model. Sport adapters provide the rules that genuinely differ by sport. A sport must not create its own duplicate referee directory or a second appointment workflow.

## 2. Existing source of truth — reuse, do not duplicate

Reuse the existing records:

- `sports_members`: the person's organization-scoped identity and contact/profile record.
- `sports_referee_profiles`: referee code, grade, permitted sports, card expiry and activity status.
- `sports_tenant_memberships`: authenticated account, tenant membership and active role.
- `sports_events`: the existing event/competition entry point.
- Existing competition and sport-specific match/session records through adapters.

Do not create `sports_officials`, another referee profile table, or sport-specific copies of referee identity. Coach profiles remain separate; a coach can only serve as an official when a sport policy explicitly permits an eligible role.

The current referee bank stores `permitted_sports` as text labels. Before using those values for authorization, map them to canonical sport-catalogue identifiers and validate legacy labels. A display label alone is not a secure eligibility key.

## 3. Shared engine boundaries

The shared engine owns:

1. Sport policy and role catalogue, versioned per sport.
2. Canonical appointment units representing an event, match, heat, round, field/range session or other officiated unit.
3. Appointment records and state transitions.
4. Eligibility evaluation against the person's existing referee profile and the selected sport policy.
5. Conflict detection for overlapping appointments.
6. Appointment history and actor/reason audit.
7. Notification outbox records and delivery status (delivery provider integration is separate).
8. Tenant isolation, authorization, idempotency and concurrency control.

A sport adapter owns only the mapping between its native event/match/session object and a canonical appointment unit, plus sport-specific validation. It must not own a second appointment table or referee directory.

## 4. Canonical model (target schema; implement only after live-schema verification)

### 4.1 Sport policy and roles

A versioned policy is keyed by tenant and canonical sport catalogue entry, with an optional organization-level override. It defines:

- role codes and labels (e.g. first referee, second referee, scorer, line judge; other sports define their own);
- required number of people per role and whether a role is mandatory;
- eligible specialist types and minimum referee grade;
- accepted licence/certificate types and validity requirements;
- permitted discipline/category/age/gender constraints where relevant;
- same-person restrictions between roles;
- conflict-of-interest restrictions;
- appointment, acceptance, decline, replacement and cancellation rules;
- approval chain, deadlines and substitution rules.

Policy data must be schema-validated, versioned and immutable once used by an appointment. Updates create a new version; historical appointments retain the policy version and evaluated snapshot.

### 4.2 Canonical appointment unit

A shared `sports_official_units` record represents the thing being officiated. It includes tenant, event, canonical sport, unit kind, schedule interval/timezone, state and a source reference resolved by a registered sport adapter.

Examples of unit kinds include `event`, `match`, `heat`, `session`, `round` and `station`. These are labels, not assumptions that every sport supports every kind.

Native source references are validated by the matching adapter before a unit can be created or changed. The generic assignment table references only the canonical unit ID. This avoids creating a parallel appointment table for each sport and avoids pretending that every sport has the same match schema.

### 4.3 Shared assignment

A single `sports_official_assignments` record references:

- tenant and canonical appointment-unit ID;
- existing referee profile/member identity and the linked auth user when available;
- sport-policy version and role code;
- state: `proposed`, `assigned`, `accepted`, `declined`, `replaced`, `cancelled`;
- assigned actor, timestamps, response deadline and response metadata;
- replacement link/reason and idempotency key.

The canonical identity decision is member-first: the referee profile/member is the business identity; the linked auth user is used for delivery and self-service response only after the existing member-account link is verified. Do not accept an arbitrary client-supplied user ID as proof that a person is the selected referee.

### 4.4 History and notifications

- `sports_official_assignment_history` is append-only and records every transition, actor, reason, policy version and timestamp.
- `sports_official_notification_outbox` stores notification intent and delivery state. The appointment transaction writes the outbox item; a separate worker/provider sends it. Do not claim an email/SMS was sent merely because an outbox row exists.

## 5. Eligibility pipeline

An appointment is allowed only when all shared and sport-specific checks pass:

1. Referee profile belongs to the same tenant and is active.
2. Existing member identity belongs to that tenant and is not archived/blocked.
3. Linked account is verified and active when self-service response is required.
4. Licence/card is current on the appointment date, if required by policy.
5. Referee grade meets the role's minimum grade.
6. Canonical sport and discipline are in the referee's permitted scope.
7. Required certificates/endorsements are present and valid.
8. Role count and role-combination rules are satisfied.
9. Person has no conflicting overlapping accepted/assigned appointment.
10. Event/unit and organization policy permit the appointment.

The generic engine evaluates shared conditions; sport adapters supply only additional constraints. A missing/unknown condition fails closed for roles where it is mandatory. No fallback to a free-text sport name for authorization.

## 6. Sport-specific adapters

The first adapters should be:

- **Volleyball:** adapt existing `sports_volleyball_matches` and `sports_volleyball_match_officials` to canonical units and role codes. Preserve current match scoring behavior. Do not dual-write old and new assignment stores. Use a controlled compatibility/read adapter during migration, then switch writes and reads together after migration tests pass.
- **Shooting:** map the existing sport/event structure to the relevant discipline, range/field, session or stage unit. Its role catalogue and qualifications must be defined from the shooting board's actual regulations; do not copy volleyball roles.
- **Other sports:** register an adapter and policy for each sport. A sport can be enabled only when its role catalogue, eligibility rules, unit mapping and tests are complete.

No sport-specific policy should be hard-coded into the shared engine. No shooting-specific roles or numeric requirements are invented in this baseline.

## 7. API and UI contract

Shared route family (final paths may follow established repository conventions):

- `GET /api/sports/official-policies?sport=...`
- `GET|POST /api/sports/official-units`
- `GET|POST /api/sports/official-assignments`
- `POST /api/sports/official-assignments/[id]/respond` (accept/decline by the assigned, verified official)
- `POST /api/sports/official-assignments/[id]/replace`
- `POST /api/sports/official-assignments/[id]/cancel`

The shared UI presents a common workflow and dynamically renders the role/qualification fields from the selected sport policy. Sport-specific screens should link into this workflow rather than reimplement it.

All handlers must resolve tenant from the authenticated session, authorize every transition, validate the current policy version, return stable conflict/validation errors and use idempotency for commands.

## 8. Security and data integrity

- Every tenant-owned row has `tenant_id`; enforce same-tenant relationships with composite foreign keys wherever possible.
- Enable and force RLS where compatible with the verified service/backend access pattern; define explicit role-specific policies.
- Never trust request `tenant_id`, `user_metadata`, sport labels or client-side eligibility decisions.
- Recheck eligibility inside the transactional assignment command; a prior UI/API read is not sufficient.
- Use row/advisory locks or equivalent transactional serialization to prevent duplicate role slots and overlapping appointments under concurrency.
- Prevent tenant, sport, unit, referee identity and policy snapshot mutation after assignment except through audited commands.
- Keep assignment history append-only for ordinary application roles.
- Keep service-role secrets server-side; do not expose them in public clients.
- Notifications are sent only from the outbox worker and are independently observable.

## 9. Migration and adoption plan

1. Verify the current schema for events, sport catalogue, referee profiles, member-account links, volleyball matches and all existing assignment rows.
2. Finalize the canonical identity and source-unit adapter against those verified keys.
3. Add the shared tables, constraints, indexes, RLS and RPC/command boundary in a new additive migration on this feature branch only.
4. Backfill existing volleyball assignments into the canonical model in a reversible, idempotent migration. Compare row counts and field-level values before switching reads/writes.
5. Switch volleyball through the adapter; retain the old table during a compatibility window. Drop nothing until a separate approved cleanup after verified parity.
6. Add shooting adapter only after its actual discipline/session schema and board regulations are confirmed.
7. Add remaining sports by configuration + adapter, not copied feature implementations.

No production SQL, Supabase branch, paid infrastructure, deployment, merge or live data write is part of this work.

## 10. Required verification before calling it operational

- Migration replay on isolated PostgreSQL from the actual repository baseline.
- RLS matrix for owner/admin, assigned referee, unassigned referee, coach/staff and another tenant.
- Positive/negative eligibility tests for grade, expired licence, sport/discipline scope and missing endorsements.
- Role cardinality and incompatible-role tests.
- Duplicate/idempotent appointment tests.
- Concurrent overlap/conflict tests.
- Accept, decline, deadline expiry, replacement and cancellation transition tests.
- Append-only history and outbox transaction tests.
- Volleyball parity test proving every old assignment maps exactly once and scores remain unaffected.
- Shooting adapter tests against confirmed shooting rules and actual schema.
- UI E2E: manager appoints; assigned referee sees and responds; manager sees updated status; public views expose only approved/public information.
- Notification provider delivery test, separately from outbox persistence.

Until these pass, status is **implemented in part / not operationally verified**.


## 11. Verified repository schema snapshot (2026-12-07)

The following facts were checked against the migrations and route handlers on this feature branch. They are implementation constraints, not assumptions:

- `sports_referee_profiles` is the existing referee bank. It has `tenant_id`, `member_id`, `referee_code`, `referee_grade`, `permitted_sports text[]`, `card_valid_until` and `activity_status`; its composite foreign key binds the profile to `sports_members(id, tenant_id)`. Reuse it; do not create another referee directory.
- `sports_member_accounts` is the verified account-to-member bridge. It uniquely links one member and one auth user per tenant. A future assignment must resolve the selected referee profile through its member and this bridge where a self-service account is required; a caller-supplied auth user ID is not sufficient.
- `sports_tenant_memberships` currently defines tenant roles in its base schema, while `sports_member_accounts` is a separate relationship. Authorization must verify both the profile/member and the account link, not treat membership as proof of referee qualification.
- The existing volleyball unit is `sports_volleyball_matches` (tenant, optional event/competition, scheduled time, teams, status). Its current assignment table is `sports_volleyball_match_officials`, with `match_id`, `user_id`, `official_role`, `status`, `assigned_by` and `created_at`; the match relationship is tenant-composite. Current role codes are `first_referee`, `second_referee`, `scorer`, `line_judge`. A trigger checks active tenant membership for the assigned auth user, but this legacy path does not itself join the referee profile or verify grade/card/sport scope.
- `sports_events` is currently a generic tenant event with free-text `sport_type` and `event_date`; the base record is not a substitute for sport-specific session/heat/round structures.
- `sports_catalogue` currently seeds only football and volleyball as sport entries in the checked migration. The referee profile still stores permitted sports as text labels. Canonical authorization therefore needs an explicit, reviewed alias-to-catalogue mapping and a safe legacy-data reconciliation; no text-label fallback is allowed.
- The checked migration directory contains no shooting-specific match/session schema or shooting catalogue seed. Therefore a shooting adapter cannot yet be implemented safely from repository evidence. Its actual event/session model and the board's approved role/qualification rules must be supplied or added as a separately verified domain foundation first.

### Consequences for the next implementation increment

1. Keep the current PR as a domain foundation; do not create shared assignment tables until the canonical identity path and legacy membership/role semantics are resolved.
2. Add a read-only schema/compatibility contract and tests first: referee profile -> member -> member account, tenant equality, active status, canonical sport mapping, and legacy volleyball assignment projection.
3. Treat the existing volleyball assignment table as a compatibility source only. Do not dual-write, bulk-backfill, or switch its API until parity and identity mapping tests exist.
4. Do not expose a shooting adapter as enabled while its event/session schema, sport catalogue entry, and official role/qualification policy remain unverified.

## 12. Live Supabase schema verification (read-only, 2026-12-07)

A read-only inspection of the configured Supabase project's public schema was performed after the compatibility changes. This is a live-schema snapshot, distinct from repository migration replay:

- The live public schema contains `sports_members`, `sports_referee_profiles`, `sports_member_accounts`, `sports_tenant_memberships`, `sports_catalogue` and `sports_catalogue_aliases`.
- The live `sports_referee_profiles` columns are `tenant_id`, `member_id`, `referee_code`, `referee_grade`, `permitted_sports text[]`, `card_valid_until` and `activity_status`. There is no `credential_codes` column in this live table; no API or adapter may query it unless a separately reviewed schema change adds it.
- The live `sports_members.status` constraint is `active | inactive | suspended`. Do not assume an `archived` status in database queries.
- The live `sports_member_accounts` table links `tenant_id`, `member_id` and `user_id`; it is the only verified account/member bridge for this path.
- The live catalogue currently has active sport codes `football` and `volleyball`. Its reviewed aliases currently include `football`, `soccer`, `فوتبال`, `volleyball` and `والیبال`. Authorization must use the catalogue code reached through the alias table, not display text or an inferred translation.
- The live public schema inspection did **not** return `sports_volleyball_matches` or `sports_volleyball_match_officials`. Therefore the volleyball API's referenced legacy source tables are not confirmed present in this live project schema, even though corresponding table definitions/handlers may exist in repository history or isolated migration replay.

### Implementation gate from this live snapshot

Do not connect or deploy a write-enabled volleyball assignment API against this live schema yet. First reconcile the absent volleyball match/assignment tables with the repository migration history and deployment target, then verify the exact table definitions, constraints and RLS in an isolated environment. Until that reconciliation is complete, only pure compatibility/policy code and tests may advance in this PR. This check performed no data writes and created no Supabase branch or paid resource.


## 13. Live migration-ledger reconciliation (read-only, 2026-12-07)

The connected Supabase project's migration ledger was queried read-only and compared with the feature branch:

- Repository migration `supabase/migrations/20261119180000_010_volleyball_operational_module.sql` exists on this branch and defines both `sports_volleyball_matches` and `sports_volleyball_match_officials` (along with the other volleyball operational tables).
- The connected project's migration ledger does **not** contain version `20261119180000` / name `010_volleyball_operational_module`. Its later recorded entries include specialist-bank, member self-service, Hall of Fame, catalogue, facilities, module-controls and competition-registration migrations, but this volleyball migration version is absent.
- This ledger result aligns with the live schema inspection in section 12, where the two volleyball tables were also absent.
- Therefore, for the connected project inspected on 2026-12-07, the repository's volleyball operational migration is not recorded as applied. This explains the schema absence more directly than assuming an unexplained table loss. The precise historical reason it was not applied is not established by these read-only checks.
- The legacy API route `app/api/sports/volleyball/matches/[matchId]/officials/route.ts` references `sports_volleyball_match_officials`. Do not treat that route as live-operational or wire the new engine into it until the deployment target and migration state are reconciled. No route request was sent and no deployment was inspected or changed in this step.

### Gate

Keep PR #70 read-only at the API boundary. Do not apply migration `20261119180000` to the live project as a shortcut: it creates the full volleyball operational schema and RLS policies, and applying it is a separate production schema change requiring explicit approval. The next safe work is to inspect the migration's complete RLS/trigger contract and validate it in a free, isolated PostgreSQL replay environment, without using real Ilam records. If no suitable isolated environment is currently available, report that limitation rather than creating a paid Supabase branch.


## 14. Volleyball migration security/contract review (source review, 2026-12-07)

The migration file was reviewed without applying it to any database. Its isolated replay passing proves that the SQL chain executes in the CI test environment; it does not prove the following business-policy gaps are resolved:

- All nine volleyball tables in this migration are configured with both RLS enabled and FORCE RLS. Tenant policies use the active-tenant-role helper; direct PUBLIC/anon table privileges are revoked.
- The legacy `sports_volleyball_match_officials` insert/update policy admits tenant owners, admins and staff. Its trigger separately requires an active tenant membership and permits either a `referee` membership or (for `scorer` only) a `staff` membership.
- That trigger validates membership only. It does not resolve `user_id` through `sports_member_accounts`, verify an active `sports_members` row, join `sports_referee_profiles`, check referee grade/card expiry, or verify canonical sport permission. Therefore it is not sufficient as the eligibility boundary for the shared assignment engine.
- The legacy unique constraint `(match_id,user_id,official_role)` prevents the same person from receiving the same role twice, but does not enforce one-person-per-role cardinality or role-combination rules. Those must be enforced transactionally by the shared policy engine, not inferred from this legacy table.
- The legacy trigger is not a substitute for authenticated command authorization: API/service entry points must derive the tenant from the authenticated context and re-check eligibility and slot constraints in the same transaction.
- Score submission and result decision are separate SECURITY DEFINER RPCs. Their existence and SQL replay do not constitute a complete appointment/acceptance lifecycle or referee self-service flow.

### Decision

Treat the volleyball migration's RLS as a useful tenant-isolation baseline, but do not reuse its legacy official-assignment trigger as the shared engine's qualification check. The new engine must enforce member/profile/account identity, role-specific eligibility, policy version, cardinality, conflict detection and audited state transitions within its own transactional command boundary. Scorer rules remain distinct from referee rules and must be explicitly represented in the volleyball policy.

No code/API/database change was made as part of this source review.


## 15. Live-schema type alignment (2026-12-07)

A concrete mismatch found during the source review was corrected on this feature branch:

- `OfficialCandidate.memberStatus` now matches the verified live constraint exactly: `active | inactive | suspended`. The unverified `archived` state was removed from the shared candidate type.
- The compatibility projection no longer models `credentialCodes` as a column on `sports_referee_profiles`, because that column is absent from the inspected live schema.
- Until a real, reviewed credential source is identified and connected, projected candidates carry an empty credential-code list. Any sport role whose policy requires a credential therefore fails closed rather than reading a nonexistent column or silently assuming a qualification.
- This is a feature-branch type/projection correction only. It does not alter the live database or activate any assignment endpoint.


## 16. Schedule-conflict helper contract (2026-12-07)

The pure conflict helper has an explicit, tested boundary:

- Only appointments with status `assigned` or `accepted` reserve the official's time.
- `proposed`, `declined`, `replaced` and `cancelled` records do not reserve time. A proposal must be rechecked when it is promoted to `assigned`; a read-time check alone is not safe against concurrent requests.
- Tenant and member identity must both match before an existing appointment can conflict. Another tenant's appointment is not considered.
- Adjacent intervals are allowed; overlapping intervals conflict.
- Invalid requested intervals fail closed. Invalid existing intervals for the same member and tenant also fail closed rather than being ignored.

The unit tests cover cross-tenant isolation, replaced/proposed states and malformed intervals.

**Important implementation limit:** `hasOfficialScheduleConflict` is currently a pure helper in the feature branch. PR #70 changes no API route or database command, and the helper is not yet wired into a transactional assignment path. It therefore does not currently prevent two concurrent appointments from being written. Before any endpoint is enabled, the command boundary must recheck conflicts and serialize competing writes transactionally (for example, with an appropriate member/time lock and database constraints), then prove the behavior with concurrent integration tests. No live database or production endpoint was changed for this review.

## 17. Transactional scheduling prerequisites (source review, 2026-12-07)

The existing volleyball migration was inspected specifically for a safe database-level schedule-conflict command. It does not yet provide enough authoritative data to implement that command without inventing policy:

- `sports_volleyball_matches` stores `scheduled_at` but has no `ends_at`, duration, or approved match-slot duration field. The pure helper accepts start and end timestamps, but the database model cannot currently supply an authoritative end time for an existing match.
- `sports_volleyball_match_officials` stores the assigned auth `user_id`, role and status. It does not store a canonical `member_id`, policy version, or a shared assignment identity. Identity must be resolved through `sports_member_accounts` and the active member/referee profile, not inferred from a caller-provided value.
- The existing table is volleyball-specific and the repository migration that creates it is absent from the connected project's migration ledger/schema snapshot. A function depending on it cannot be enabled against that live project.
- A row lock on the target match alone would not serialize two different matches competing for the same official. A safe implementation needs a deterministic per-tenant/per-member transaction lock (or equivalent database-enforced serialization), then re-reads all conflicting appointments and validates the official's eligibility and unit composition before inserting. It must recheck on promotion from proposed to assigned as well.
- The duration/end-time rule must be an approved sport policy or persisted match-slot value. Do not assume a standard duration, add a guessed default, or treat the next match's start as the prior match's end.

### Safe next implementation gate

Before writing an assignment RPC/migration, obtain or define an approved source for match end time/duration and confirm the canonical shared assignment storage contract. Then implement the database command and a concurrent two-session integration test in the free PostgreSQL migration-replay environment. Keep the live Supabase project and existing API untouched until schema reconciliation and explicit production approval. This source review made no database or API changes.


## 18. Competition schedule source reconciliation (repository review, 2026-12-07)

The repository contains a broader competition-engine design at `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md`. It proposes a shared `sports_competition_schedule` record with mandatory `starts_at`, `ends_at` and `timezone_name`, and a `sports_competition_officials` concept. This is a **PROPOSED DDL — NOT EXECUTED** design, not an approved live schema or an existing runtime source.

The proposal is useful evidence that a sport-neutral schedule interval belongs at the competition scheduling layer, rather than in a volleyball-only duration default. It does not yet authorize the shared officials engine to depend on those table names or columns:
- The competition design explicitly requires exact SQL types, constraints and object names to be checked against a fresh live-schema snapshot before implementation.
- Its official identity section leaves a decision open between member-only, user-only or a constrained dual reference.
- The live schema snapshot in section 12 does not establish that the proposed schedule/official tables exist.
- The current volleyball match source still has only `scheduled_at`; no approved end-time source or duration rule was found in the inspected route/migration.

### Decision for PR #70

1. Treat `sports_competition_schedule.starts_at/ends_at/timezone_name` as the preferred **design candidate**, not as a verified dependency.
2. Do not add an inferred duration to volleyball matches and do not create a second sport-specific schedule store.
3. Before executable DDL, reconcile the competition-engine proposal with the live schema and formally settle canonical assignment identity and the source-to-canonical-unit adapter contract.
4. Keep the shared helper's required start/end interval and fail-closed behavior. Missing, malformed or non-positive intervals must remain ineligible for appointment.
5. The next implementation increment can safely strengthen isolated tests and document the contract; it must not introduce a production migration or API write path until those design gates are resolved.

This review found no approved runtime schedule-duration source. It made no database, deployment or production changes.


## 19. Canonical identity and schedule ownership decisions (architecture decision, 2026-12-07)

This section resolves two open design questions for the shared officials engine. It is an architecture decision for the feature branch; it does not create or authorize database objects.

### 19.1 Canonical official identity: member-first, no caller-selected dual identity

**Decision:** the canonical business identity of an official assignment is the existing `sports_members.id` within its tenant, reached through one verified `sports_referee_profiles` row. The assignment must reference the referee profile/member relationship with tenant-consistent keys. An auth `user_id` is not a second independently selectable identity and must never be accepted from the client as the official's identity.

When account-based self-service or notification is needed, resolve the auth user from `sports_member_accounts` using the already-verified `(tenant_id, member_id)` link at command time. If the link is missing, duplicated, inactive or cross-tenant, account-dependent actions fail closed; the business assignment identity remains the member/profile, not a guessed auth user.

Consequences:
- Do not implement the competition design's open `official_member_id + official_user_id` dual-reference option.
- Do not create separate member-identity and user-identity assignments for the same person.
- Keep scorer/staff exceptions explicit in the sport policy; they do not weaken identity or tenant checks.
- History records the canonical member/profile and the authenticated actor separately.

### 19.2 Schedule interval ownership: competition schedule is authoritative where present

**Decision:** for competition-backed units, the approved schedule interval is sourced from the competition scheduling record (`sports_competition_schedule.starts_at`, `ends_at`, `timezone_name`) once that proposed model is implemented and verified. The officials engine must not independently invent or default a match duration.

The competition design's `sports_competition_officials` table is not adopted as a second assignment store. Official assignments remain owned by the shared `sports_official_assignments` lifecycle. A schedule record describes when/where a unit occurs; an official assignment describes who is appointed to it. These are separate responsibilities, not duplicate appointment stores.

For units not backed by a competition schedule, a registered sport adapter must provide an authoritative, validated interval from its native source. If no such source exists, the unit is not eligible for conflict-checked appointment. The adapter must not manufacture an end time.

### 19.3 Canonical unit mapping contract

- A canonical official unit identifies one officiated source object and its tenant/sport context.
- For competition-backed units, it maps to exactly one verified schedule row; the schedule row owns the interval.
- The adapter validates source ownership and same-tenant/same-competition relationships before the shared command can act.
- The shared assignment stores the canonical unit reference and member-first official identity; it does not copy a guessed duration or accept arbitrary source IDs from the client.
- Any future schema must enforce uniqueness of the source mapping and tenant-consistent foreign keys, so one native scheduled unit cannot silently become multiple canonical units.
- If a source object has no authoritative schedule interval, appointment creation/promotion is rejected until its schedule is completed.

### 19.4 Remaining implementation gate

These decisions settle the logical direction, but the competition DDL is still marked PROPOSED and NOT EXECUTED, and the live schema snapshot has not verified those schedule tables. Before executable migration/RPC work:
1. Reconcile the competition migration history and live schema, including the exact event/competition/schedule keys and constraints.
2. Design the canonical unit-to-schedule FK/adapter against those verified keys.
3. Implement member-level transactional serialization and re-read all conflicting assigned/accepted intervals in the same command.
4. Add concurrent two-session PostgreSQL integration tests in the free CI replay environment.
5. Keep the old volleyball migration/API and the live Supabase project unchanged until separate explicit approval.

No live data was read or changed for this architecture decision. No migration, deployment, merge or paid resource was created.


## 20. Competition schedule migration/live-schema reconciliation (read-only, 2026-12-07)

The competition DDL proposal and connected Supabase migration ledger/live schema were reconciled without applying changes.

### Repository migration evidence

- The repository contains `20261202095335_sports_competition_registration_workflow.sql`. It extends `sports_events` with registration window/capacity fields and creates `sports_competition_registrations`.
- That migration does **not** create `sports_competitions`, `sports_competition_schedule`, or `sports_competition_officials`.
- The competition DDL design remains explicitly marked `PROPOSED DDL — NOT EXECUTED`.
- The volleyball operational migration `20261119180000_010_volleyball_operational_module.sql` remains in the repository but is not in the connected project's migration ledger.

### Connected project evidence

The read-only migration ledger includes `20261202095335 / sports_competition_registration_workflow`, but does not include a migration for the proposed competition schedule/officials DDL or the volleyball operational module.

The live public schema confirms:
- `sports_events` has `event_date timestamptz NOT NULL`, `sport_type text`, optional `sport_catalogue_id`, and registration fields.
- `sports_competition_registrations` exists with `tenant_id`, `event_id`, `member_id`, status and document path.
- None of `sports_competitions`, `sports_competition_schedule`, `sports_competition_officials`, `sports_official_units`, `sports_official_assignments`, `sports_volleyball_matches` or `sports_volleyball_match_officials` was returned by the live-schema column inspection.
- The current `sports_events.event_date` is a single timestamp, not an authoritative interval. It cannot be used as an end time or silently expanded into a duration.

### Implementation decision

1. There is currently **no verified live schedule table** for the shared officials engine to reference.
2. The existing event timestamp and registration workflow are not substitutes for a scheduled officiating unit.
3. Do not create an officials RPC that references proposed-but-absent competition tables, and do not add a guessed duration to `sports_events` or volleyball.
4. The next database design must be additive and coordinated with the competition engine: establish the approved competition schedule schema first (or a reviewed equivalent), then attach the shared canonical official-unit mapping to its verified key.
5. Keep the assignment lifecycle in the shared officials store only; the competition design's proposed officials table remains deferred to avoid parallel appointment records.
6. The next safe implementation task is to produce an isolated PostgreSQL contract test for the future schedule/official-unit relationship and concurrency boundary. It must use no real Ilam rows and must not be applied to the connected Supabase project.

This was a metadata/schema/migration-ledger check only. No member or athlete records were queried, and no database writes, migrations, deployments, merges or paid resources were created.


## 21. Isolated schedule contract guard (2026-12-07)

Added a pure, database-independent contract in `lib/sports/officials/schedule-contract.ts` with tests in `tests/sports-officials-schedule-contract.test.ts`.

The contract rejects:
- missing tenant/event/canonical sport or native source identity;
- timestamps without an explicit UTC offset;
- invalid timestamps and non-positive intervals;
- unknown IANA timezone identifiers;
- duplicate native source mappings within the same tenant.

The same source identifier remains valid across distinct tenants or distinct source kinds. This contract validates an adapter input; it does not create a schedule, infer a duration, establish that a source row exists, or replace database uniqueness/transactional locking. It is intentionally independent of the absent live schedule tables.

The dedicated test is included in `npm test`. This increment adds no migration, SQL, live data, API write path, or UI behavior. It is not evidence of end-to-end operational readiness.


## 22. Competition and schedule foundation migration (2026-12-07)

An additive migration candidate has now been added on this feature branch:

- `supabase/migrations/20261207150000_sports_competition_core.sql`
- `public.sports_competitions` is tenant-scoped and references an existing `sports_events` row through the verified composite `(event_id, tenant_id)` key.
- A competition requires a canonical `sports_catalogue` identifier. A trigger rejects missing event catalogue identity or a competition sport that differs from the event's canonical sport; free-text `sport_type` is not used for authorization.
- `public.sports_competition_schedule` stores explicit `starts_at`, `ends_at`, IANA timezone, schedule unit kind and lifecycle status. It references its competition with a tenant-composite FK and rejects non-positive intervals and unknown timezone names.
- Both tables ENABLE and FORCE RLS. Authenticated active tenant members can read; active tenant owners/admins can write. No delete privilege is granted.
- The migration does not backfill, rewrite or re-parent existing `sports_competition_registrations`; those remain event-scoped for backward compatibility.
- The migration does not create an official assignment table, appointment RPC, native sport adapter, overlap exclusion constraint, or transaction lock. Those remain subsequent increments and must be implemented against this verified schedule source.
- CI assertion file: `tests/sports-competition-core-assertions.sql`, added to migration replay after the migration chain.

This is branch-only work. It has not been applied to the live Supabase project. Operational status remains unverified until migration replay, RLS tests, transactional scheduling tests and application integration pass.
