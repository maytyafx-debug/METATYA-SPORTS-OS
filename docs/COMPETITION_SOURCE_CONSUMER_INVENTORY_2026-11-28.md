# Competition Source & Consumer Inventory

**Date:** 2026-11-28  
**Branch:** `security/parallel-hardening-prep-20261126`  
**PR:** #37 — Draft / unmerged  
**Status:** Bounded source inventory and design reconciliation; no executable changes  
**Production writes:** None

## 1. Scope and evidence boundary

This inventory is based on direct branch read-back of the files listed below, the PR changed-file list, and the previously recorded read-only live catalog/migration-ledger findings.

It is not a claim of exhaustive repository-wide static analysis. GitHub code search used in this pass did not return useful branch-scoped results, and the repository search endpoint indexes the default branch. Remaining RPC/view/export/job consumers must be enumerated from the complete source tree and SQL definitions before DDL.

## 2. Confirmed source consumers

| Source | Data / behavior observed | Compatibility requirement |
|---|---|---|
| `app/api/sports/events/route.ts` | GET/POST directly read/write existing `sports_events`; tenant-scoped; event title/date/sport/catalogue/location | Keep event identity and API response contract |
| `app/api/sports/results/route.ts` | GET/POST directly read/write `sports_results` with `member_id`, `event_id`, score, rank, notes | Preserve legacy member-to-event result semantics |
| `app/api/public/sports-feed/route.ts` | Calls `get_public_sports_feed`, announcements, directory and honors RPCs; public cache headers | New competition projection must not duplicate event cards or expose private identity |
| `app/api/sports/reports/route.ts` | Counts `sports_events` and `sports_results` separately; events filtered by `event_date`, results by `created_at` | Keep metric meanings/date bases or version new metrics |
| `app/api/sports/volleyball/teams/route.ts` | GET/POST use `sports_volleyball_teams` | Sport-specific team model must map to shared team identity, not become a second source of truth |
| `app/api/sports/volleyball/teams/[teamId]/members/route.ts` | GET/POST use `sports_volleyball_team_members`; active roster members join `sports_members` | Map to shared temporal team membership; preserve sport-specific jersey/position/captain attributes |
| `app/api/sports/volleyball/competitions/[competitionId]/teams/route.ts` | GET/POST use `sports_volleyball_competition_teams` | This is team-entry management, not general member self-registration |
| `app/api/sports/volleyball/matches/[matchId]/rosters/route.ts` | GET/POST use `sports_volleyball_match_rosters`; POST upserts a batch | Preserve match roster adapter and team membership checks |
| `app/volleyball/page.tsx` | UI manages teams, competitions, team entries, fixtures, standings, rosters, sets and result decisions through volleyball APIs | Do not break current UI contract during shared-core cutover |
| `supabase/migrations/20261119180000_010_volleyball_operational_module.sql` | Proposed nine-table volleyball subsystem, RLS, policies, triggers and score RPCs | Unledgered and absent from live catalog; do not execute unchanged |

The source-level review also reconfirms the previously documented publication UI/page and portal feed consumer. They retain the existing event/result publication identity and must be covered by regression tests.

## 3. Sport-specific schema observed in the unledgered migration

The migration defines these nine relations:

1. `sports_volleyball_teams`
2. `sports_volleyball_team_members`
3. `sports_volleyball_competitions`
4. `sports_volleyball_competition_teams`
5. `sports_volleyball_matches`
6. `sports_volleyball_match_officials`
7. `sports_volleyball_match_sets`
8. `sports_volleyball_match_rosters`
9. `sports_volleyball_result_audit`

### 3.1 Important relationship facts

- `sports_volleyball_competitions` has its own tenant-scoped identity and does not contain an `event_id`.
- `sports_volleyball_matches.event_id` is nullable and references `sports_events(id, tenant_id)`.
- `sports_volleyball_matches.competition_id` is independently nullable and references `sports_volleyball_competitions(id, tenant_id)`.
- The migration does not enforce that when both match references are populated, the event is the parent event of the competition (the competition currently has no event parent).
- A match may therefore be event-only, competition-only, both, or neither under the proposed schema. This needs an explicit shared contract; do not silently assume all fixtures belong to an event.
- `sports_volleyball_competition_teams` is a team entry table, with `status` registered/withdrawn and unique `(competition_id, team_id)). It is not a generic application/approval workflow.
- `sports_volleyball_team_members` has unique `(team_id, member_id)`; this prevents multiple historical membership rows for the same pair and does not implement the approved shared temporal membership contract.
- `sports_volleyball_match_rosters` is match-specific and has a unique match/team/member key; its trigger checks the selected team is one of the match teams and the member is active on that team.
- Match officials are keyed to `auth.users`, with duties `first_referee`, `second_referee`, `scorer`, `line_judge` and states `assigned`, `accepted`, `declined`, `replaced`. These semantics must be preserved by an adapter.
- Match scores are stored as sets, and score submission/approval uses transactional RPCs plus an append-only audit table. These sport-specific scoring semantics must not be forced into a generic metric table without a clear adapter.

## 4. Registration distinction

Three workflows must remain distinct:

1. **Public inquiry:** general public contact/request intake; it is not an approved competition registration and must not create a participant.
2. **Competition registration (shared future core):** a pending application for one individual or one team, category and competition; approval creates one participant/entry atomically.
3. **Volleyball team entry:** an already-existing team is entered into a competition through the sport-specific team-entry workflow. The current source does not provide a generic member registration approval lifecycle.

The shared core may normalize the identity/lifecycle, but sport-specific team entry must be adapted without changing existing business meaning.

## 5. Authorization and deployment blockers

- Volleyball API GET routes use `canReadVolleyballOperations`; POST routes use a mix of explicit role arrays and generic capability checks. These are not a single assignment-scoped policy.
- The proposed volleyball migration calls `private.has_active_tenant_role(uuid,text[])`; previous live catalog inspection confirmed that helper is absent from the current live database.
- The migration is not in the live migration ledger and no `sports_volleyball_*` table was found in the live catalog.
- Therefore the routes are source code only; their operational data dependency is not present in the live DB.
- No migration, RPC, API route or RLS change is authorized by this inventory.

## 6. Canonical target model and adapter boundaries

| Shared core identity | Sport-specific adapter |
|---|---|
| Tenant-scoped team identity | Volleyball team profile fields: gender, age group, category, season, home venue |
| Temporal team membership | Jersey number, position, captain flag |
| Competition identity, optionally linked to an event | Volleyball format, points policy, season and competition-specific configuration |
| Competition entry / approved participant | Volleyball team pool, seed and roster policy |
| Generic scheduled unit | Volleyball match fixture, home/away teams, best-of format, venue |
| Generic assignment principal + temporal assignment | Volleyball official duties and accepted/declined/replaced lifecycle |
| Generic approved result lifecycle/history | Match sets, score validation, standings points and tie-break calculation |

The adapter must use tenant-aware foreign keys and one authoritative identity per concept. Do not dual-write generic and volleyball tables as independent masters. A cutover must define a read/write authority and backfill/reconciliation plan before implementation.

## 7. Migration and regression gates

1. Reconcile the complete live ledger and exact source dependencies; do not fabricate historical ledger rows.
2. Decide whether a competition's event link is nullable; current volleyball source supports independent competition and event contexts.
3. Decide how standalone competitions appear publicly and how event-linked competitions are nested in the public feed.
4. Define one canonical team identity and temporal team-membership model before adapting volleyball tables.
5. Define how current team entries become shared competition entries without inventing applicant approval for existing records.
6. Define schedule/match/official/result adapter mappings and preserve volleyball result RPC transaction boundaries.
7. Reconcile all roles, helper functions, RLS and grants with the live catalog; the missing helper is a hard blocker.
8. Inventory every SQL RPC, view, trigger, export, scheduled job and UI/API consumer in the complete tree.
9. Replay only a reviewed forward migration sequence against a disposable PostgreSQL 17 restore.
10. Regression-test legacy event/result APIs, publication management, public feed/cache, reports, volleyball dashboard, team membership, competition entries, match rosters, score submission, result approval, tenant isolation and privacy.
11. Obtain explicit approval before any production migration, merge or deployment.

## 8. Current outcome

This inventory is a bounded source-level reconciliation only. It adds no schema, does not alter APIs or UI, and does not change production. Tests, build, migration replay, deployment and merge were not performed.
