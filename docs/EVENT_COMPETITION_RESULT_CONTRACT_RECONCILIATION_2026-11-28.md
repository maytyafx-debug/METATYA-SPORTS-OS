# Event / Competition / Result Contract Reconciliation

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 (Draft; no merge/deploy)  
**Evidence:** source read-back of event/result APIs, publication API/UI, public feed API/UI, reports API, existing competition DDL design, and live catalog reconciliation.  
**Production writes:** none.

## 1. Decision

Retain `sports_events` as the canonical tenant-scoped, dated, publishable event identity. A competition is a distinct, optional child configuration/resource attached to an event through `sports_competitions.event_id`, as already proposed in `docs/architecture/COMPETITION_ENGINE_DDL_DESIGN.md`.

Do not replace, rename, or duplicate `sports_events`. Do not repurpose `sports_results` as team-match results.

This is the least disruptive interpretation consistent with both the current source code and the existing proposed DDL. It remains a source-contract decision, not an approved executable migration.

## 2. Source contract observed

| Surface | Current behavior | Compatibility requirement |
|---|---|---|
| `GET/POST /api/sports/events` | Lists and creates `sports_events`; required title/date; optional sport, catalogue, location; tenant scoped | Keep response shape, event identity, status and date behavior |
| `GET/POST /api/sports/results` | Lists and creates individual member results with `member_id`, `event_id`, score, rank and notes | Keep direct event/member references and current API contract |
| `PATCH /api/sports/publication` | Publishes/unpublishes event or result by type/id; records actor/time; tenant filter | Preserve event/result publication lifecycle |
| `GET /api/public/sports-feed` | Calls `get_public_sports_feed`; returns event and result feed items for configured tenant | Preserve item_type, item_id, title, sport, event date/location, score/rank and publication ordering |
| `app/publication/page.tsx` | Manager UI loads both existing APIs and toggles publication | No forced migration of existing UI or publication identifiers |
| `app/portal/public-feed.tsx` | Separates event and result feed rows; calendar labels events as event/competition | New competition data must not silently duplicate calendar entries |
| `GET /api/sports/reports` | Counts events/results separately; event window uses `event_date`, result window uses `created_at`; CSV mirrors counts | Preserve metric meanings or explicitly version changed report semantics |

## 3. Database evidence and implications

The live catalog confirms:
- `sports_events` is tenant-owned, dated, status-bearing, catalogue-linked and has publication fields.
- `sports_results` references both `sports_events` and `sports_members` using tenant-aware composite foreign keys.
- Existing result rows are individual/member-to-event results, not team-vs-team match outcomes.
- `sports_events` and `sports_results` are already consumed by the publication feed and reports.

Consequently:
1. A competition configuration may be attached to one event, with tenant-aware FK `(event_id, tenant_id)`.
2. Multiple competitions per event are not assumed until product rules confirm whether an event can host multiple age/gender/division formats. The proposed DDL must document and enforce the selected cardinality.
3. Existing `sports_results` remains the legacy/individual result contract. Competition participant/round/record results need a separate model and a defined adapter; no ambiguous dual-write.
4. Team fixtures/matches remain a separate domain concept and must not be inferred from an event or an individual result.
5. Public event visibility remains controlled by `sports_events.is_public`. A result is publicly returned only when both its own `is_public` and its parent event's `is_public` are true. Preserve this parent gate.
6. The public feed currently exposes result score/rank without member identity; this privacy property must remain.

## 4. Canonical domain vocabulary

- **Event (`sports_events`):** the dated, tenant-owned public/operational container: title, sport, venue/location, lifecycle and publication.
- **Competition (`sports_competitions`):** optional ruleset/configuration and registration lifecycle under an event; carries competition code, format, ruleset/version and configuration.
- **Competition stage/round:** a phase inside a competition.
- **Scheduled unit:** a session/heat/match/station scheduled inside a competition; its subtype/participant model is sport-specific.
- **Match:** a fixture between teams where the sport requires team-vs-team play. It is not synonymous with every scheduled unit.
- **Legacy event result (`sports_results`):** current individual member result directly linked to an event.
- **Competition record/result:** future competition-scoped result linked to an approved participant and stage/scheduled unit, with an explicit projection/adapter to public feeds and reports if required.

## 5. Migration and API sequencing gates

No executable migration or route modification is authorized by this document. Before DDL:
1. Confirm business cardinality: one event to one-or-many competitions, including multi-category competitions and events that are not competitions.
2. Inspect every consumer of `sports_events` and `sports_results` across pages, API routes, RPCs, storage exports, scheduled jobs and SQL views; this document covers the identified core consumers, not a claim that all possible consumers were exhaustively runtime-tested.
3. Define participant identity (individual/team), registration approval, withdrawal, category assignment, round and schedule lifecycle.
4. Define competition result authority and the exact compatibility projection into public feed and reports. Never create duplicate public event cards for a child competition by default.
5. Define transactionality, tenant-aware constraints, RLS and role/resource authorization; reconcile against actual live helper availability.
6. Replay the forward-only migration sequence against a disposable PostgreSQL 17 restore, then run direct SQL/RLS, API, privacy, report and public-feed regression tests.
7. Only after all gates and explicit owner approval may a separate production change be considered.

## 6. Known gaps / unresolved decisions

- Event-to-competition cardinality and whether every competition must have a parent event require explicit product confirmation.
- Public feed representation of multiple child competitions is not yet specified; default is one event card with optional competition detail, not duplicated event cards.
- Existing `sports_results` cannot represent team fixture scores or a multi-round competition record without loss of meaning.
- Current reports count rows, not validated competition standings or medal tables. New metrics must be separately named/versioned.
- Existing report date filters use different date semantics for events and results; do not silently normalize them during schema work.
- The current public feed is RPC-based and cached for 60 seconds; publication/unpublication acceptance tests must include cache invalidation/expiry expectations.
- Existing publication UI uses event/result type identifiers and must remain backward-compatible until a deliberate UI cutover.

## 7. Verification boundary

Source files were fetched from the PR branch and read. The live catalog evidence is from the previously recorded read-only inspection. No source files were modified in this step; no tests, build, migration replay, SQL writes, ACL changes, deployment, or merge were performed.
