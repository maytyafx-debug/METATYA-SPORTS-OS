# Competition Registration and Participant Model — Reconciliation Addendum

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — remains Draft / unmerged  
**Status:** design decision and implementation gates only; no migration or runtime changes.

## 1. New evidence reviewed

The branch contains a volleyball-specific competition subsystem in the unledgered migration `20261119180000_010_volleyball_operational_module.sql` and corresponding routes. It models:
- volleyball competitions independently, without a required `sports_events` parent;
- teams as competition entrants through `sports_volleyball_competition_teams`;
- fixtures through `sports_volleyball_matches`, with both `event_id` and `competition_id` optional;
- match outcomes/sets and match officials in separate volleyball tables.

The public portal `/api/public/sports-inquiries` is a general intake/request form, not a competition registration workflow. It cannot be treated as a source of approved competition entrants.

This migration remains unledgered and is not live. Its presence in the branch is not proof of a deployed volleyball schema.

## 2. Revised event–competition relationship

The earlier assumption that every competition must have a parent event is too restrictive for the existing source design. Adopt this logical relationship instead:

- One event may have zero, one, or multiple competitions.
- A competition may optionally reference one event.
- A competition may exist independently of a public event.
- A scheduled match/fixture may reference a competition, and may optionally reference an event for calendar/reporting context.
- If both a match's `event_id` and `competition_id` are set, the database must enforce that the event is the competition's linked event, unless a documented exception model is introduced.

**Design change:** In the proposed shared `sports_competitions`, `event_id` becomes nullable. Retain the tenant-aware composite FK when populated. This supersedes the earlier non-null parent assumption in the proposed competition DDL, but does not change the live `sports_events` or `sports_results` contracts.

## 3. Canonical participant/registration model

A competition entrant is exactly one of:
- an individual member (`member_id`), or
- a team (`team_id`).

The shared registration workflow remains:
1. Applicant submits a registration request with an idempotency key.
2. The request is pending and does not count as an approved participant.
3. An authorized reviewer approves or rejects it with actor, timestamp and reason policy.
4. Approval atomically creates exactly one participant/entry.
5. Withdrawal changes the registration/entry lifecycle without deleting its audit trail.
6. Re-application is a new registration attempt under an explicit policy; never overwrite a historical decision.

Required integrity:
- Exactly one of `member_id` or `team_id` is non-null.
- The referenced member/team belongs to the same tenant.
- Category belongs to the same competition and tenant.
- A participant is created only from an approved registration.
- Duplicate active entries are prevented by a constraint/index matching the selected re-entry policy.
- Team roster membership is separately validated; registering a team does not implicitly enroll every member as an individual entrant.
- A team entry and an individual entry are distinct participant types and must not be combined in standings without an explicit scoring rule.

## 4. Shared core and sport-specific adapters

The shared competition engine owns:
- competition identity and lifecycle;
- categories and eligibility rule versions;
- registrations and approval history;
- approved participants;
- rounds/stages and generic schedule metadata;
- result record lifecycle, approval and audit history.

Sport-specific adapters own:
- fixture/heat/session subtype;
- sport-specific team/individual composition;
- match/set/period scoring structures;
- tie-break and standings calculations;
- sport-specific roster and official role semantics.

For volleyball, the existing source model suggests a future adapter from shared competition/team/participant identities to fixtures and set results. Do not create a second authoritative competition or entrant registry. Do not wire the adapter until migration history, role/RLS, schema and match constraints are reconciled.

## 5. Category and age eligibility rules

Categories are scoped to one competition and versioned. Each category may define:
- age range and authoritative age-as-of date;
- gender/category code where applicable;
- eligibility rules schema/version;
- effective dates.

Age is calculated from the authoritative member profile at the configured reference date. Do not copy date of birth or private profile data into registration/participant records. Persist the selected category and rule version used at approval so later rule changes do not rewrite historical eligibility decisions.

For team entries, eligibility may depend on roster composition. This must be a sport adapter policy (e.g. minimum/maximum roster size and member category rules), not a generic assumption in the core.

## 6. Open cardinality and lifecycle decisions

The logical model is now clear enough to proceed with a schema contract, but these decisions remain before executable DDL:
1. Whether one member may enter multiple categories in the same competition.
2. Whether a member may enter both individual and team categories in the same competition.
3. Whether a team can have multiple rosters/categories in one competition.
4. Whether withdrawn/rejected applicants may reapply and how duplicate active entries are constrained.
5. Whether team composition is snapshotted at registration, at roster lock, or both with history.
6. Whether public registration is enabled, and whether guardian review/consent is required for minors.
7. Whether an event can be linked to multiple competitions with different public display cards or a single event card with nested competition details.
8. Whether volleyball's current format/points fields map to generic ruleset configuration or remain adapter-specific.

No assumption is made that public inquiries are competition registrations.

## 7. Implementation order

1. Finalize generic team identity and temporal team membership contract, reusing the existing tenant-aware `sports_members` identity.
2. Finalize nullable event link and competition cardinality.
3. Finalize registration-to-participant approval transaction and re-entry constraints.
4. Define adapter contracts for team fixtures and sport-specific records.
5. Reconcile the unledgered volleyball migration with live migration ledger and current helper/role availability; do not execute it unchanged.
6. Produce SQL only after exact live constraints and parent unique keys are freshly verified.
7. Replay on isolated PostgreSQL 17 and run tenant/RLS, concurrency, privacy, API and public-feed regression tests.
8. Require explicit approval before any production database change.

## 8. Verification boundary

Files were read from the PR branch. This is a source-level design reconciliation only. No SQL, DDL, DML, ACL, API wiring, tests, build, deployment or merge was performed.
