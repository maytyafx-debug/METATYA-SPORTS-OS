# Competition, Registration, Participant & Result Model Decisions

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft; merge/deploy not authorized  
**Status:** Logical model decision record; no executable DDL  
**Production writes:** None

## 1. Purpose and evidence boundary

This decision record reconciles:

- `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md`;
- `docs/SPORTS_SHARED_OPERATIONAL_DATA_MODEL_CONTRACT_2026-11-28.md`;
- `docs/EVENT_COMPETITION_RESULT_CONTRACT_RECONCILIATION_2026-11-28.md`;
- the previously read-only-verified live contracts for `sports_events`, `sports_results`, and `sports_members`.

The source surfaces explicitly identified by the event/result reconciliation are:

| Surface | Existing contract that must remain compatible |
|---|---|
| `GET/POST /api/sports/events` | Existing tenant-scoped event identity, title/date, sport/catalogue/location and status |
| `GET/POST /api/sports/results` | Individual member result directly linked to an event |
| `PATCH /api/sports/publication` | Existing event/result type + ID publication workflow |
| `GET /api/public/sports-feed` | Existing event/result feed projection and privacy behavior |
| `app/publication/page.tsx` | Existing event/result publication management UI |
| `app/portal/public-feed.tsx` | Existing public event/result rendering and calendar behavior |
| `GET /api/sports/reports` | Existing event/result counts and distinct date-window semantics |

This is a bounded source inventory inherited from the previous reconciliation, not a claim that every RPC, view, export, job, or consumer in the repository has now been exhaustively enumerated. That complete inventory remains a pre-DDL gate.

## 2. Canonical hierarchy and cardinality

Recommended phase-one hierarchy:

```text
sports_events (existing, canonical dated/public event)
  0..1 parent per competition; 0..N competitions per event
  └── N sports_competitions (event_id nullable)
        ├── N sports_competition_categories
        ├── N sports_competition_rounds
        ├── N sports_competition_registrations
        │     └── 0..1 approved sports_competition_participants
        ├── N sports_competition_schedule
        │     └── N schedule entries (participant/slot links)
        └── N sports_competition_records
              └── N append-only result-history events
```

### Decisions

1. **Event → Competition: optional one-to-many.** One event may contain multiple independently configured competitions (for example, distinct age/division/format groups) without creating duplicate event rows. A competition may reference zero or one event; when populated, use the tenant-aware `(event_id, tenant_id)` reference. This reconciles the shared design with the existing sport-specific source model, where competitions can exist independently.
2. **Event is not a competition.** An event may have zero competitions and remains valid as a standalone public/operational event; a competition may also exist without a public event.
3. **Public representation:** default to one event card when an event exists. Competition details may be nested or linked from that card. Do not emit one duplicate event card per child competition. Standalone competitions require a separately defined public listing policy.
4. **Category belongs to a competition.** A category is not a tenant-global category and cannot be referenced across competitions or tenants.
5. **Round belongs to a competition.** Parent rounds must remain within the same competition and tenant. Cycle prevention requires transactional validation; a simple self-FK is not sufficient.
6. **Schedule unit belongs to a competition.** A scheduled session/slot may represent a sport-specific unit; it is not automatically a team match.
7. **Match remains a distinct team fixture.** It must not be inferred from an event, schedule row, or individual result. The inspected volleyball source permits `event_id` and `competition_id` on a match to be independently nullable; if both are populated, enforce that the event matches the competition's optional parent.

The one-to-many choice is the recommended logical model for multi-division events. It is not a claim that current live data already contains competition rows or that the DDL is approved for execution.

## 3. Registration identity and lifecycle

### 3.1 Applicant identity

A registration represents a request to enter a specific competition/category. It is separate from the approved participant record.

The registration identity must be exactly one of:

- an existing individual `sports_members` identity; or
- a team identity from the shared `sports_teams` model, only after that model and its tenant-aware constraints are approved and implemented.

The invariant is XOR: exactly one applicant identity is populated. Do not use a free-text name as a substitute for a verified member/team identity.

### 3.2 Category selection

- A registration requests zero or one category in its competition.
- If a competition requires categories, category selection becomes mandatory by that competition's versioned configuration.
- If an applicant seeks entry into multiple categories, create separate registration/entry requests, each with its own idempotency key. This avoids one registration ambiguously producing several participants.
- Eligibility is evaluated against the authoritative member/team data and the category ruleset version. Do not copy birth date or sensitive profile data into competition rows.
- Persist the selected category and eligibility/ruleset version used for the decision so historical approvals remain explainable.
- Age reference date and any non-age eligibility criteria must be configured per competition/category; do not hard-code a universal age calculation policy.

### 3.3 Lifecycle

Recommended transition model:

| From | To | Meaning |
|---|---|---|
| — | pending | Valid request accepted |
| pending | approved | Authorized reviewer approves |
| pending | rejected | Authorized reviewer rejects with decision metadata |
| pending | withdrawn | Applicant withdraws before decision |
| approved | withdrawn | Entry is withdrawn under competition policy; participant state must be reconciled atomically |
| approved | — | Creates exactly one participant for this registration |

Reapplication after withdrawal is not silently defined here. The preferred audit-safe direction is to preserve the old registration and create a new request with a new idempotency key, but whether the product permits this and whether an existing participant code may be reused requires an explicit business rule.

Decision metadata (`reviewed_by`, `reviewed_at`, reason where required) must be written atomically with the status transition. A client must not directly set an approval status.

### 3.4 Idempotency and duplicate policy

- Idempotency is scoped by tenant + competition + submitter/request identity as finalized in the API contract.
- Repeating the same idempotency key with the same canonical payload returns the original request outcome.
- Reusing the same key with a different payload returns a conflict.
- Idempotency is not a substitute for business duplicate detection.
- Whether one member/team may hold multiple simultaneous entries in the same category is a product decision still requiring confirmation. Until then, do not invent a broad unique constraint that blocks legitimate multi-entry formats.

## 4. Approved participant projection

A participant is the accepted entry into one competition, not a second athlete directory and not merely a copy of the registration.

Recommended rules:

1. A participant is created only by the same trusted transaction that approves a pending registration.
2. One registration creates at most one participant (`UNIQUE(registration_id)`).
3. Participant carries competition and tenant identity, approved registration reference, assigned category, participant code and participation/check-in lifecycle.
4. Composite foreign keys enforce that registration and category belong to the same competition and tenant.
5. A participant code is unique within its competition, not globally.
6. Withdrawal/disqualification/completion changes participant lifecycle; it does not erase the registration or result history.
7. Corrections to an approved category require an explicit audited transition. Do not silently rewrite the category used by already-approved records.
8. Team participants are allowed only after the shared team model is implemented. A team participant is not expanded into separate individual participants implicitly. If a sport requires a team roster, that roster is a separate competition/team-entry relation with member-level eligibility and its own lifecycle.

The existing shared operational model defines team entries separately from match fixtures. The competition engine must reuse that shared identity rather than invent a second team registry.

## 5. Schedule and participant linkage

The current optional `sports_competition_schedule_entries` proposal links a schedule unit to an individual participant. It is insufficient if team entries are supported without a generalized entry identity.

Before DDL, choose one of these approaches:

- **Preferred normalized approach:** introduce a competition-entry identity that can reference exactly one approved individual participant or one approved team entry; schedule entries reference that identity.
- **Alternative:** separate individual and team schedule-entry relations, only if sport modules demonstrably need different constraints and lifecycle.

Do not add nullable `participant_id` and `team_id` columns without an XOR constraint and matching composite tenant/competition FKs. Do not assume one schedule slot has only one entrant: capacity and slot multiplicity must be explicit and sport-specific.

Schedule conflict prevention must be concurrency-safe. A preflight SELECT alone is not sufficient for venue, official, or participant overlap protection.

## 6. Competition result authority and legacy compatibility

### 6.1 Keep the legacy contract intact

Existing `sports_results` remains the individual member-to-event result model with its current tenant-aware member/event references and publication behavior.

Do not:
- rename or repurpose `sports_results`;
- make it represent team fixtures or multi-round competition records;
- dual-write the same result into both legacy and new stores without a single authoritative transaction and reconciliation policy;
- change report counts/date semantics without versioning the report contract.

### 6.2 New competition result authority

For competition-managed results, `sports_competition_records` is the proposed authoritative record store:

- record references one approved participant and one competition;
- optional round and schedule references must belong to that same competition and tenant;
- metric code, unit, precision, rounding, tie rules and outcome semantics are versioned;
- submission, approval, rejection, correction and invalidation are explicit transitions;
- optimistic versioning and idempotency prevent lost updates and duplicate submissions;
- every state-changing operation appends a history row atomically;
- only approved records may contribute to official standings/public projections.

A record may contain one typed metric per row. If a result requires multiple metrics, attempts, or sub-scores, the schema must define whether each is a separate record or a structured versioned payload. This must be settled by sport-module adapters rather than inferred from generic JSON.

### 6.3 Public feed and reporting projection

- Legacy event/result feed items retain their current identifiers and semantics.
- New competition results must use a separately typed projection, such as a competition-result item, with stable competition/participant references and no accidental exposure of private member identity.
- The parent event publication gate remains mandatory. A competition result must not become public while its parent event is unpublished.
- A public result projection must require an approved record and explicit publication policy; approval alone is not equivalent to public consent.
- The default public event list remains one event card, with competition details nested/linked.
- Reports must name new competition metrics separately (for example, approved competition records or official standings). Do not merge them into legacy result counts without a versioned migration of report semantics.
- Existing report date filters remain unchanged: event metrics use event date; legacy result metrics use created_at. New competition metric date basis must be explicitly named.
- The public feed's current RPC/cache behavior (including the previously observed 60-second cache) must be included in publication/unpublication regression tests.

### 6.4 Adapter boundary

If competition records need to appear alongside legacy result feed items, define one read projection/adapter as the single translation boundary. It must:
- identify the source type and source ID;
- preserve the source's tenant and parent event;
- filter to approved + explicitly public records and published parent event;
- preserve privacy by omitting member identity unless a separate lawful/consented public identity contract exists;
- avoid writing back into `sports_results`;
- be deterministic and testable for duplicate suppression.

## 7. Tenant, authorization and privacy constraints

- Every new row is tenant-owned and carries `tenant_id`.
- Every relationship uses composite tenant-aware foreign keys.
- Tenant ID is derived from the authenticated session/active membership, never trusted from request payload.
- Authorization checks the exact competition/resource and action; tenant role alone is not sufficient for operational roles.
- Registration decisions, participant changes, result approvals and publication are server-side commands.
- Cross-tenant lookups, guessed IDs, expired/revoked assignments and missing authorization dependencies deny access.
- Public projections expose only explicitly approved and published fields.
- No date of birth, private contact, national identifier, or encrypted private envelope is copied into competition records, feed payloads or audit snapshots.
- Audit history is append-only for ordinary application roles and records actor, timestamp, transition, resource and bounded reason.

RLS, grants, helper availability and role names must be freshly reconciled against the live catalog before SQL design is finalized. The previously observed absence of `private.has_active_tenant_role(uuid,text[])` means the old DDL's reference to that helper is not safe to copy forward unchanged.

## 8. Required transaction boundaries

The following operations must be atomic trusted commands/RPCs or equivalent server-side transactions:

1. Submit registration + idempotency reservation.
2. Approve registration + create exactly one participant + audit event.
3. Reject/withdraw registration + decision/audit metadata.
4. Change participant status/category + audit event.
5. Allocate/reallocate schedule entry + concurrency-safe conflict validation.
6. Submit result + idempotency/version check.
7. Approve/reject/correct/invalidate result + append-only history.
8. Publish/unpublish a competition projection + parent-event gate and cache behavior.

No UI/API route should independently perform a multi-step sequence that can leave partial state.

## 9. Pre-DDL unresolved business decisions

These are intentionally not guessed:

1. Whether a standalone competition without an event is publicly listed, and under which publication workflow.
2. Whether one member/team may submit multiple entries in the same competition/category.
3. Whether withdrawn registrations may be resubmitted and whether participant codes may be reused.
4. Whether a team entry is in phase one or deferred until shared teams and team memberships exist.
5. Whether one schedule slot may contain multiple entries and what capacity means for each sport.
6. Which competition result metric schemas, units, precision, tie and ranking rules are required by each sport module.
7. Whether a competition result is publicly publishable independently from its parent event (if a parent event exists, its publication gate must remain satisfied).
8. Whether the public feed displays aggregate standings, per-participant outcomes, or both.
9. Whether competition-level registration is open to self-service members, authorized staff, or both.
10. Exact consent/guardian approval rules for public participant identity and under-18 publication.
11. The canonical competition-result date for reports and exports.

## 10. Implementation gates

Before executable DDL or API wiring:

- [ ] Complete repository inventory of all event/result/competition/registration/participant/round/schedule/match consumers, including RPCs, views, exports and jobs.
- [ ] Reconfirm live parent keys, tenant FKs, RLS, grants, roles and authorization helpers.
- [ ] Finalize the entry identity abstraction for individual and team entrants.
- [ ] Finalize duplicate/reapplication policy and schedule capacity semantics.
- [ ] Finalize result metric schemas and public/report projection.
- [ ] Produce migration dependency graph with no duplicate event/result abstractions.
- [ ] Replay forward migrations against disposable PostgreSQL 17 restored from a verified backup.
- [ ] Test cross-tenant constraints, RLS, direct SQL/API parity, concurrency, idempotency and history immutability.
- [ ] Regression-test existing event/result APIs, publication UI, public feed, cache behavior and reports.
- [ ] Obtain separate explicit approval for any production migration, merge or deployment.

## 11. Current outcome

This record defines a recommended logical model and explicit unresolved decisions only. Its event-parent cardinality was corrected after reviewing the branch's competition reconciliation addendum and volleyball source migration. It does not create or modify database objects, API routes, UI, RLS policies, grants, or production data. No tests, build, migration replay, merge or deployment are claimed or authorized.
