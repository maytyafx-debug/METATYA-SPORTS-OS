# Sports OS — Shared Schema vs Live Catalog Reconciliation

**Snapshot:** 2026-11-28  
**Repository branch:** `security/parallel-hardening-prep-20261126`  
**Supabase project:** `megbqtoihsuouiaxpifl`  
**Method:** read-only catalog inspection and migration-ledger read  
**Production writes:** None.

## 1. Executive decision

Do not create a second generic event/competition abstraction until the semantics of the existing `sports_events` table are resolved.

The live database already contains:
- `sports_events` with tenant identity, title, sport type, event date, location, status, public publication fields, and optional `sport_catalogue_id`;
- `sports_results` linked to both event and member through composite tenant-aware foreign keys;
- `sports_members` with unique `(id, tenant_id)`;
- `sports_catalogue` as the existing sport reference.

The proposed shared model must therefore be revised: retain `sports_events` as the existing event identity; decide whether a competition is a distinct child resource of an event or whether a subset of events is itself a competition. Do not create `sports_competitions` as a duplicate until that domain decision and API inventory are complete.

## 2. Read-only live evidence

The migration ledger returned 49 rows and ends at version `20261128051545`.

The verbose catalog listing confirmed:
- `sports_tenants`, `sports_tenant_memberships`, `sports_members`, `sports_events`, and `sports_results` exist;
- `sports_teams`, `sports_team_members`, `sports_competitions`, `sports_competition_teams`, and `sports_matches` do not appear in the live public catalog;
- no volleyball operational tables were found in the live catalog.

Targeted catalog SQL confirmed the following exact structures.

### 2.1 `sports_members`

Columns relevant to this model:
- `id uuid NOT NULL`, primary key;
- `tenant_id uuid NOT NULL`;
- `full_name text NOT NULL`;
- `sport_type text NULL`;
- `status text NOT NULL DEFAULT 'active'`, check: active/inactive/suspended;
- `sport_catalogue_id uuid NULL`;
- existing private/contact columns are outside the team-membership model and must not be copied into team tables.

Constraints:
- `UNIQUE (id, tenant_id)`;
- `FOREIGN KEY (tenant_id) REFERENCES sports_tenants(id)`;
- `sport_catalogue_id` references `sports_catalogue(id)`.

Decision: a future `sports_team_members` relation can use `FOREIGN KEY (member_id, tenant_id) REFERENCES sports_members(id, tenant_id)`. Confirm delete behavior and historical retention policy before selecting cascade/restrict semantics. Prefer RESTRICT for historical membership references unless an approved retention policy says otherwise.

### 2.2 `sports_events`

Columns:
- `id uuid NOT NULL`, primary key;
- `tenant_id uuid NOT NULL`;
- `title text NOT NULL`;
- `sport_type text NULL`;
- `event_date timestamptz NOT NULL`;
- `location text NULL`;
- `status text NOT NULL DEFAULT 'scheduled'`, allowed: scheduled/ongoing/completed/cancelled;
- `is_public boolean NOT NULL DEFAULT false`;
- `published_at timestamptz NULL`, `published_by uuid NULL`;
- `sport_catalogue_id uuid NULL`.

Constraints/indexes:
- `UNIQUE (id, tenant_id)`;
- tenant FK to `sports_tenants`;
- optional catalogue FK to `sports_catalogue`;
- indexes on tenant/date and public tenant/date.

Decision: preserve this relation and its publication contract. Do not rename, replace, or repurpose it in a new migration. A later competition model may reference `(event_id, tenant_id)` if domain analysis confirms a competition is a child of an event. It must not assume every event is a competition.

### 2.3 `sports_results`

Columns include `member_id`, `event_id`, `score`, `rank`, publication state, and tenant.

Constraints:
- `FOREIGN KEY (event_id, tenant_id) REFERENCES sports_events(id, tenant_id)`;
- `FOREIGN KEY (member_id, tenant_id) REFERENCES sports_members(id, tenant_id)`.

Decision: this is an individual/member result model, not sufficient evidence of a team match/fixture model. Do not attach team-match scores to it without an explicit result-domain design. A sport-specific result extension may link to a future shared match while preserving the existing member/event result pathway.

### 2.4 Membership helper

The read-only function lookup for `private.has_active_tenant_role` returned no function row in the current live catalog. Do not rely on this helper in new migrations unless a separate reviewed forward migration defines it and tests its grants, owner, search_path, and negative cases.

## 3. Revised shared model

### Keep existing
- `sports_tenants`;
- `sports_tenant_memberships`;
- `sports_members`;
- `sports_catalogue`;
- `sports_events`;
- `sports_results`.

### Add only after design approval and disposable replay
1. `sports_teams`: team identity; use `sport_catalogue_id` as the canonical sport reference where applicable, not an unconstrained free-form `sport_code` alone.
2. `sports_team_members`: historical member-to-team relationship, composite tenant FK to both team and member.
3. Competition semantics decision:
   - Option A: competition is a distinct resource linked to one event via `(event_id, tenant_id)`;
   - Option B: existing event is the competition identity and a separate competition table is unnecessary.
   Choose only after reviewing product workflows and every event/result API.
4. `sports_matches`: only if fixture-level matches are a real shared concept across target sports; references shared team IDs and, where applicable, the selected competition identity.
5. `sports_team_assignments` and competition assignments only after their referenced resources and helper/RLS contract exist.

## 4. Important relational refinements

- Team and member links use composite tenant-aware foreign keys.
- Team and sport consistency must be enforced against `sports_catalogue`, not by trusting client-supplied text.
- If teams can span multiple sports, the data model must explicitly represent that; do not silently force one sport per team.
- Historical team membership should not cascade-delete when a member or team is removed. Prefer soft lifecycle states and RESTRICT semantics; exact FK actions need review against existing deletion policies.
- Event and match are not synonyms: an event can contain multiple competitions/matches, but this hierarchy must be confirmed by product requirements.
- Existing `sports_results` remains the source for its current member/event result use case. A future match-result extension needs a clear relationship and public publication contract.

## 5. Migration sequence after reconciliation

0. Inventory every event/result API, UI, publication RPC, report, and foreign key.
1. Decide and document event-versus-competition semantics.
2. Add `sports_teams` with tenant key, catalogue relationship, lifecycle, and narrow RLS.
3. Add `sports_team_members` with composite FKs, temporal membership, and history retention.
4. If required, add a distinct competition resource linked to existing events; otherwise use existing events as the competition parent and skip a duplicate table.
5. Add shared matches only after team and competition identities are stable.
6. Add team/competition assignments with lifecycle, append-only audit, and assignment-scoped RLS.
7. Adapt sport-specific modules and official roles.
8. Integrate API authorization only after disposable PostgreSQL 17 replay and direct RLS/API parity tests.

Each step is a new forward-only migration. Do not modify old migration files, insert synthetic ledger rows, or apply migrations to production during this phase.

## 6. Required tests

- cross-tenant member/team/event references rejected;
- team sport reference must match catalogue policy;
- ended team membership remains historical and cannot authorize current roster access;
- member/event result behavior remains unchanged;
- public event publication behavior remains unchanged;
- competition-to-event cardinality and lifecycle match the selected domain rule;
- match participants are valid teams and, where applicable, registered in the same competition;
- all assignment reads/writes are tenant- and resource-scoped;
- direct authenticated SQL and API decisions match;
- missing helper or schema dependency fails closed.

## 7. Verification boundary

This document records read-only inspection only. No DDL, DML, ACL, RLS, migration-ledger, secret, API, or production setting was changed. No migration replay, SQL integration test, application test, build, or deployment was run.
