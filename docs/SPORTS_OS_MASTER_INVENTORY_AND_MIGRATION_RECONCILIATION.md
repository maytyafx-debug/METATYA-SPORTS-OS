# METATYA SPORTS OS — Master Product Inventory & Migration Reconciliation

**Audit date:** 2026-11-24  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Audit branch:** `feat/sports-os-master-inventory-v1`  
**Baseline branch:** `feat/athlete-portal-auth-v1`  
**Baseline commit:** `55e86be05863221dc2ede4d22d3cfef5047f2d3a`  
**Supabase project:** `megbqtoihsuouiaxpifl`

## 1. Purpose and evidence rules

This is the single product inventory and database reconciliation register for the Ilam Provincial Sports OS. It consolidates approved requirements, repository evidence, live schema evidence, known PR work, and release blockers.

A requirement is not implementation evidence. A page or API is not operational proof. Every capability must be tracked separately across:
- **Requirement:** approved / proposed
- **Design:** documented / missing
- **Code:** present / partial / absent / not yet audited
- **Database:** live / migration pending / absent / not applicable
- **Security:** RLS and server authorization verified / partial / not audited
- **Tests:** CI / isolated integration / browser E2E / missing
- **Runtime:** operational / preview-only / not deployed / not verified

No capability may be called operational without evidence for the relevant layers.

## 2. Canonical product boundary

METATYA SPORTS OS is one unified application for the Ilam provincial sports organization, with two connected but distinct experiences:
1. **Internal management portal:** authenticated, role- and organization-scoped management workflows.
2. **Public portal:** public information and service requests for athletes, families, clubs, and the community.

Sport-specific experiences are modules inside this product. A sport is never a separate tenant, deployment, repository, or independent product boundary. Legitimate organizations may be isolated through tenant/organization scope.

Shared services include identity, authorization, settings, audit, publication, files, notifications, reporting, integrations, data import/export, backup/recovery, and migration governance.

## 3. Live database baseline — read-only

### 3.1 Migration reconciliation counts

The repository migration directory on the audit baseline contains **36 SQL files**. The connected Supabase migration ledger contains **21 versions**.

- Matched versions: **16**
- Repository files not present in the live ledger: **20**
- Live ledger versions without a matching repository file: **5**

The arithmetic is consistent: 36 repository files = 16 matched + 20 pending; 21 live versions = 16 matched + 5 missing local sources.

### 3.2 Repository migrations pending in the live ledger

These files exist in the repository but their versions are not recorded in the connected live migration ledger. **Do not bulk-apply them.** Each must first be reconciled against live schema, objects, policies, historical changes, dependencies, and isolated replay.

| Version | File |
|---|---|
| 20261119120000 | `20261119120000_sports_tenant_security_alignment.sql` |
| 20261119150000 | `20261119150000_sports_member_history_hardening.sql` |
| 20261119180000 | `20261119180000_010_volleyball_operational_module.sql` |
| 20261119200000 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` |
| 20261123120000 | `20261123120000_sports_rbac_api_contract_alignment.sql` |
| 20261123143000 | `20261123143000_public_sports_inquiries.sql` |
| 20261123160000 | `20261123160000_public_sports_publication.sql` |
| 20261123170000 | `20261123170000_public_announcements.sql` |
| 20261123180000 | `20261123180000_public_sports_directory.sql` |
| 20261123210000 | `20261123210000_sports_honors_gallery.sql` |
| 20261123220000 | `20261123220000_sports_honors_storage.sql` |
| 20261123230000 | `20261123230000_sports_inquiry_membership_review.sql` |
| 20261123234000 | `20261123234000_sports_honors_active_tenant_publication.sql` |
| 20261123235000 | `20261123235000_sports_catalogue_foundation.sql` |
| 20261124001000 | `20261124001000_sports_catalogue_nullable_references.sql` |
| 20261124010000 | `20261124010000_sports_facility_booking_and_reporting.sql` |
| 20261124020000 | `20261124020000_federation_directory_and_booking_audit.sql` |
| 20261124040000 | `20261124040000_sports_public_facility_intake.sql` |
| 20261124050000 | `20261124050000_sports_facility_hours_and_blocks.sql` |
| 20261124060000 | `20261124060000_sports_catalogue_public_and_submission_rpc.sql` |

### 3.3 Live migration versions whose source files are missing

These five versions exist in the live Supabase ledger but no file with the same version prefix exists in the audited repository migration directory:

| Live version | Ledger name | Recovery status |
|---|---|---|
| 20261122121039 | `specialist_information_banks` | Source recovery required |
| 20261122121217 | `specialist_bank_privilege_hardening` | Source recovery required |
| 20261122121406 | `backfill_existing_athlete_profiles` | Source recovery required |
| 20261122121506 | `specialist_audit_after_write` | Source recovery required |
| 20261122170424 | `sports_sensitive_fields_phase1_copy` | Source recovery required |

Do not fabricate historical migration files from the current schema. Recover original SQL from historical commits, pull requests, CI artifacts, backups, or other verifiable source. If the original source cannot be recovered, document the evidence gap and prepare a separately reviewed forward-reconciliation migration; never mark a fabricated historical file as original.

### 3.4 Live sports schema inventory

Read-only inspection found **12 public tables with the `sports_` prefix**:

- `sports_tenants`
- `sports_tenant_memberships`
- `sports_members`
- `sports_events`
- `sports_results`
- `sports_member_history`
- `sports_athlete_profiles`
- `sports_coach_profiles`
- `sports_referee_profiles`
- `sports_specialist_profile_history`
- `sports_member_accounts`
- `sports_membership_renewal_requests`

All 12 have RLS enabled. Seven have FORCE RLS enabled; five do not:
- FORCE RLS: `sports_events`, `sports_member_accounts`, `sports_members`, `sports_membership_renewal_requests`, `sports_results`, `sports_tenant_memberships`, `sports_tenants`.
- RLS enabled but not FORCE: `sports_athlete_profiles`, `sports_coach_profiles`, `sports_member_history`, `sports_referee_profiles`, `sports_specialist_profile_history`.

This is an audit item, not an automatic instruction to enable FORCE RLS. Review table ownership, trusted server access, policies, and expected service-role behavior before proposing changes.

The public schema contains 19 base tables in total; the other seven are not sports-prefixed and must not be altered as part of the Sports OS work without a separate scope decision.

### 3.5 Confirmed live access boundaries

- The athlete account-link and renewal-request tables exist and have RLS plus FORCE RLS.
- The account-link table is SELECT-scoped by self/admin policy; authenticated INSERT is revoked. Trusted server-side service-role provisioning is the intended write path.
- Athlete self-read policies are present for member, result, and related event rows; owner/admin/referee access remains in place.
- Sensitive member fields `phone` and `birth_date` exist in the live member table. Prior audit evidence says they are not selectable by ordinary authenticated sessions; re-check grants and API response allowlists during each security review.
- No real athlete account or seed record was created for the portal validation.
- The Data API exposure configuration for the two self-service tables remains pending manual verification in Supabase Dashboard > Integrations > Data API. Do not grant anonymous access.

## 4. Product Master Inventory

Status labels:
- **Verified foundation:** direct repository and/or live evidence exists for the stated layer.
- **Partial:** some code/schema/design exists, but acceptance criteria are incomplete.
- **Migration pending:** repository SQL exists but is not recorded in the live ledger.
- **Design / backlog:** approved or documented scope without verified implementation.
- **Not verified:** insufficient evidence; do not assume present or absent until route/API/source audit.

| Domain / capability | Current evidence | Status | Remaining integrated work |
|---|---|---|---|
| Unified product, two portals | Architecture and requirements docs; public `/portal` and internal management experience | Partial | Complete navigation, role matrix, public/private publication and end-to-end authorization review |
| Organization / tenant core | Live tenants and memberships, tenant-scoped API patterns | Verified foundation | Two-tenant positive/negative tests, delegated hierarchy and governance review |
| User, role, permission management | Live membership roles and RLS; RBAC/API alignment migration pending | Partial / migration pending | Reconcile role capability matrix against every API, page and database policy |
| Athlete/member registry | Live `sports_members`, member API and history | Partial | Full CRUD, validation, deduplication, sensitive-field boundaries, audit coverage |
| Athlete self-service | Dedicated login, account linking, digital card, scoped results, renewal request | Partial | Real synthetic-account browser E2E, recovery/invitation, QR verification, honors, insurance, tuition, receipts, correction requests, guardian consent |
| Coach registry and profiles | Live `sports_coach_profiles` and admin RLS policy | Partial | Dedicated admin workflow/API, credential lifecycle, assignment and tests |
| Referee registry and profiles | Live `sports_referee_profiles` and admin RLS policy | Partial | Dedicated admin workflow/API, qualification/validity lifecycle, event assignment and tests |
| Specialist profiles and history | Live specialist profile/history tables and five unmatched migration ledger versions | Partial / source drift | Recover exact five historical sources, review privacy grants, history triggers and audit semantics |
| Champions, honors, medals, certificates | Honors API/page code; `sports_honors` absent from live table inventory; related SQL pending | Migration pending | Reconcile all honors SQL, consent/guardian approval, publication lifecycle, digital certificate and QR verification |
| Digital athlete ID / QR | First visual digital card | Partial | Signed verification token, public minimal verification endpoint, expiry/revocation and privacy tests |
| Sport and discipline catalogue | Catalogue contract and SQL files in repo; catalogue tables not in live table list | Migration pending | Reconcile pending catalogue migrations; approved provincial list; map legacy free-text labels without destructive backfill |
| Teams, training groups, coaches and attendance | Domain requirements and broader operational proposal | Design / not verified | Map shared contracts and identify existing code before implementation |
| Events and competitions | Live events/results; public publication and event workflows in code/SQL | Partial / migration pending | Registration, eligibility, capacity, schedules, approvals, result review and public publication E2E |
| Sport-specific modules | Volleyball module migration and tests exist in repo but migration is pending; other modules require audit | Partial / migration pending | Isolated replay, route/API/tenant contract, sport-module acceptance tests; no separate system per sport |
| Facility and venue registry | Design and migration files in repo; no live `sports_facilities` table in current inventory | Migration pending | Schema reconciliation, hours, capacity, amenities, maintenance blocks and public directory |
| Facility reservations | Reservation/reporting, audit, intake and hours migrations pending | Migration pending | Concurrency-safe overlap prevention, review lifecycle, public request versus confirmed booking, audit and retention |
| Public news and announcements | Code/docs and SQL migrations present; live database application not confirmed | Migration pending | Verify publication RPC, tenant config, withdrawal, public field allowlists and abuse controls |
| Public clubs/facilities directory | Design/code and migration files present; live migration not confirmed | Migration pending | Review public field allowlist, owner review, consent, tenant scoping and directory E2E |
| Public inquiry and membership intake | Inquiry workflow code/SQL and review migration present | Migration pending | Verify public tenant config, abuse controls, pending-only state and admin review; inquiry must not create active membership |
| Athlete talent identification and development | Initial dashboard summarizes available members/sport/results | Partial | Qualified assessments, evidence, growth file, coach/mentor links, county talent map and guardian consent |
| Finance and accounting | Legacy `finance_ledger` observed with RLS but no policies in prior audit | Blocked / not ready | Define least-privilege finance roles, invoices, fees, payment reconciliation, receipts, refunds and audit before use |
| Tuition, competition payments and receipts | Approved requirements; no verified complete provider/reconciliation lifecycle | Design / not ready | Provider integration, idempotency, receipt issuance, refund/reconciliation and finance permissions |
| Received checks, سند cover sheets, purchase requests/documents | Approved requirements, no verified complete workflows | Design / not verified | Build auditable document and approval workflows after finance access model |
| Clubs, academies and facilities data bank | Organization hierarchy and directory requirements; facility migration pending | Partial | Canonical registries, ownership, status, public visibility and operational relationships |
| Office OS: correspondence, meetings, resolutions, tasks | Approved roadmap | Design / backlog | Unified document numbering, assignment, deadlines, approvals, versioning and audit |
| Governance and compliance | Approved roadmap and organization hierarchy requirements | Design / backlog | Regulation versions, resolutions, contracts, compliance reminders and delegated performance |
| Notifications and communications | SMS/email/Telegram integrations approved in scope | Design / not verified | Consent-aware preferences, templates, delivery log, retry, provider secrets and failure monitoring |
| Sports API / Integration Hub | Approved roadmap | Design / backlog | Versioned adapters, webhooks, API keys/secrets, rate limits and integration audit |
| Reports and sports intelligence | Reporting proposal and facility/report migration files pending | Partial / migration pending | Source provenance, tenant-scoped exports, national/provincial dashboards and privacy-safe aggregates |
| Talent Marketplace and sponsorship | Separate Draft PR #15; broad multi-domain marketplace design | Draft / not integrated | Preserve separate public multi-domain model; review dependency and privacy gates; integrate only after shared-core contract review |
| Security, privacy and safeguarding | RLS across live sports tables; athlete self-service controls; production backlog | Partial | Exhaustive route/RLS audit, minors/guardian lifecycle, consent revoke, private fields, storage and export audit |
| Audit and history | Member and specialist history tables; some append-only proposals | Partial | Consistent event schema, coverage of privileged/financial/publication changes and tamper-resistant retention |
| Backup, restore and continuity | Production backlog documents requirements; no verified restore drill | Not verified / release blocker | Isolated backup/restore drill, retention, integrity and tenant boundary verification |
| Monitoring and operational reliability | CI and staging infrastructure exist | Partial | Runtime health checks, logs, metrics, alerts, incident runbooks and operational evidence |
| Accessibility, localization and responsive UX | Persian RTL interface is a product requirement; route-level verification incomplete | Not verified | Accessibility, keyboard, mobile, RTL and language acceptance checks |

## 5. Current PR and branch integration map

- PR #18 — athlete sign-in and self-service foundation; Draft, not merged. Head commit: `55e86be05863221dc2ede4d22d3cfef5047f2d3a`.
- PR #17 — athlete services/honors/development dashboard integration; Draft, not merged. It is the base of PR #18 and must be reviewed in dependency order.
- PR #15 — sport-agnostic Talent Marketplace; Draft, not merged or integrated into the Sports OS release line.
- PR #11 — volleyball federation operations workspace; Draft status and exact current branch relationship must be rechecked before integration.
- PRs #12–#14 contain governance, platform-owner and RBAC/security work that must be reconciled against current live policies and branch heads before any consolidation.

Do not merge PRs automatically. Preserve existing functionality and consolidate by dependency order after comparing file-level diffs and tests.

## 6. Integrated execution sequence

### Gate A — Migration source recovery and schema reconciliation
1. Freeze any bulk migration execution.
2. Recover the five missing historical SQL sources from verifiable commit/PR/artifact history.
3. For each of the 20 pending repository files, compare intended DDL, current live objects, policies, grants, triggers, data, and dependencies.
4. Classify each file as: already applied under another version, partially applied, safe pending, superseded, conflicting, or unknown.
5. Replay the exact candidate sequence in an isolated PostgreSQL/Supabase-compatible environment.
6. Produce a reviewed forward-reconciliation plan with explicit rollback and data-preservation notes. Do not rewrite history or mark migrations applied without evidence.

### Gate B — Shared product and security inventory
1. Complete exhaustive route, API, server action, RPC, storage, and page inventory.
2. Map each capability to its database tables, API contracts, roles, tenant scope, public fields, and audit events.
3. Verify RLS, FORCE RLS, grants, column privileges, storage policies, and service-role-only operations.
4. Run two-user/two-tenant positive and negative tests using synthetic fixtures only.
5. Verify guardian/consent, sensitive-field and public publication boundaries.

### Gate C — Branch consolidation
1. Compare PR #17 and PR #18 in dependency order.
2. Reconcile PR #11 and PR #13/#14 security dependencies without duplicating shared platform work.
3. Keep PR #15's marketplace data boundary separate until shared identity, consent, privacy and sponsorship contracts are reviewed.
4. Run CI, migration replay, security tests, typecheck, lint, dependency audit and production build on the final consolidated candidate.
5. Create a single integration proposal; do not merge without explicit approval.

### Gate D — Operational acceptance
1. Build synthetic test accounts and records only after approval of a test plan.
2. Run browser E2E for internal and public portals, athlete, manager, coach/referee where supported, and public visitor.
3. Verify payment provider sandbox, notification test channels, document storage and audit workflows before enabling any live integrations.
4. Complete backup/restore drill, monitoring, privacy and accessibility reviews.
5. Provide final installation/operations guide only after the system is operational.

## 7. Explicit safety and release constraints

- No live Supabase DDL, DML, migration, seed, grant, policy, Auth or storage mutation without fresh explicit user approval.
- No Netlify configuration change or deployment without separate explicit approval.
- No PR merge, branch deletion, force push, or production release without explicit approval.
- Do not expose service-role credentials to the browser.
- Do not grant anonymous access to private athlete, financial, health, or internal operational data.
- Use synthetic test data for validation; do not create or modify real athlete records as test fixtures.
- Do not alter the seven non-sports public tables as part of this work without separate scope approval.
- Do not remove approved product requirements because they are not in the current MVP.

## 8. Immediate next deliverable

The next audit artifact must be a per-migration reconciliation ledger with one row per version and these columns:
`version`, `repo_file`, `live_ledger`, `objects_created`, `objects_currently_present`, `policy/grant_delta`, `data_effect`, `isolated_replay`, `classification`, `rollback`, `evidence`.

The five missing historical sources must have separate recovery records. The 20 pending files must be reviewed one by one. No live migration is authorized by this document.


## 9. Detailed per-file live reconciliation — read-only snapshot 2026-11-24

Classification is based on the current 21-entry live ledger, source SQL on `feat/athlete-portal-auth-v1`, and live PostgreSQL catalog queries. Object-name presence is not sufficient to prove exact SQL parity. In particular, policies with alternate names, triggers, grants, and function bodies must be compared by definition before any migration decision.

| Version / file | Observed live effects | Classification | Required disposition |
|---|---|---|---|
| 20261119120000 `sports_tenant_security_alignment` | `sports_member_private` absent; `private.has_active_tenant_role` and last-owner guard absent; some tenant-immutability triggers and active-tenant policy effects exist under a mixture of names; exact policy/grant parity not established | **PARTIAL / OVERLAPPING** | Compare full trigger, policy, helper and column-ACL definitions. Do not replay as-is. |
| 20261119150000 `sports_member_history_hardening` | `sports_member_history` exists; two expected admin policies exist; two expected indexes are absent; RLS is enabled but FORCE RLS is false; broad table privileges remain | **PARTIAL / SECURITY REVIEW REQUIRED** | Reconcile exact FK/index definitions and grants. Resolve history-table privileges before replay. |
| 20261119180000 `010_volleyball_operational_module` | All ten declared Volleyball operational tables, its RPCs, policies, triggers and indexes were absent from the live catalog | **EFFECTS NOT FOUND** | Candidate for isolated replay only after full dependency and authorization review. |
| 20261119200000 `016_member_history_audit_and_private_grant_revoke` | Member-history table exists, but its audit functions and triggers are absent; prerequisite private-member table is absent | **PARTIAL / DEPENDENCY ABSENT** | Rebuild the dependency chain and verify append-only semantics in isolation. |
| 20261123120000 `sports_rbac_api_contract_alignment` | Authenticated DELETE privileges and matching delete policies still exist on members, events and results; migration's revocation/drop effects are not present | **EFFECTS NOT FOUND** | Compare every API/UI path for hard-delete assumptions, then test soft-delete/status behavior before considering revocation. |
| 20261123143000 `public_sports_inquiries` | Inquiry table, submit RPC, policies and indexes absent | **EFFECTS NOT FOUND** | Isolated replay; review public abuse controls, consent, pending-only state and admin review. |
| 20261123160000 `public_sports_publication` | Public feed RPC and supporting indexes absent | **EFFECTS NOT FOUND** | Review public projection and data allowlist before replay. |
| 20261123170000 `public_announcements` | Announcement table, public RPC, policies and indexes absent | **EFFECTS NOT FOUND** | Isolated replay and publication/withdrawal authorization tests. |
| 20261123180000 `public_sports_directory` | Public directory table, RPC, policies and indexes absent | **EFFECTS NOT FOUND** | Review directory field allowlist, consent, moderation and tenant visibility. |
| 20261123210000 `sports_honors_gallery` | `sports_honors`, public read RPC, policies and indexes absent | **EFFECTS NOT FOUND** | Review guardian consent, publication workflow, certificate metadata and tenant scope. |
| 20261123220000 `sports_honors_storage` | Honor-image helper and storage policies absent; no matching honors/sports storage bucket was returned by the live bucket query | **EFFECTS NOT FOUND** | Design private bucket, upload validation, signed read path, ownership and retention before replay. |
| 20261123230000 `sports_inquiry_membership_review` | Inquiry-decision table, review RPC, policies and indexes absent | **EFFECTS NOT FOUND** | Depends on public inquiry schema; test approval/rejection and ensure inquiry never directly activates membership. |
| 20261123234000 `sports_honors_active_tenant_publication` | Public honor helper and replacement public policy absent | **EFFECTS NOT FOUND** | Depends on honors foundation and storage access contract. |
| 20261123235000 `sports_catalogue_foundation` | Catalogue and alias tables, policies and indexes absent | **EFFECTS NOT FOUND** | Review canonical code uniqueness, hierarchy, alias matching and legacy-label mapping. |
| 20261124001000 `sports_catalogue_nullable_references` | Expected catalogue-reference indexes absent; no `sport_catalogue_id` column was found in the inspected public tables | **PRECONDITION ABSENT** | Must follow catalogue foundation and verify every ALTER target before replay. |
| 20261124010000 `sports_facility_booking_and_reporting` | Facilities and booking tables, overlap function, policies, triggers and indexes absent | **EFFECTS NOT FOUND** | Isolated concurrency tests and tenant-scoped booking authorization required. |
| 20261124020000 `federation_directory_and_booking_audit` | Federation directory and booking-audit tables, audit function, policies, trigger and indexes absent | **EFFECTS NOT FOUND** | Depends on facility/booking foundation. |
| 20261124040000 `sports_public_facility_intake` | Public facility inquiry/decision tables and public RPCs, policies, triggers and indexes absent | **EFFECTS NOT FOUND** | Depends on facility foundation; review public rate limits and privacy-safe availability output. |
| 20261124050000 `sports_facility_hours_and_blocks` | Hours, blocks and block-audit tables, validation/availability functions, policies, triggers and indexes absent | **EFFECTS NOT FOUND** | Depends on facilities and bookings; run timezone, operating-hour and overlap tests. |
| 20261124060000 `sports_catalogue_public_and_submission_rpc` | Public catalogue and catalogue-aware inquiry RPCs absent | **PRECONDITION ABSENT** | Depends on catalogue and public inquiry foundations. |

### 9.1 Five live ledger entries without exact local source

The five versions below remain in the live ledger but no matching timestamped file was found in the audited migration directory. GitHub commit/code searches for the exact version/name terms returned no source match in the accessible repository history. PR #10 restored a separate earlier historical chain; it does **not** restore these five later versions.

| Version | Ledger name | Live observable evidence | Recovery result |
|---|---|---|---|
| 20261122121039 | `specialist_information_banks` | Athlete, coach and referee profile tables and specialist history table exist; `create_sports_specialist` exists | Exact original SQL not found; do not reconstruct as historical source |
| 20261122121217 | `specialist_bank_privilege_hardening` | Profile/history RLS policies exist; role grants require further exact ACL comparison | Exact original SQL not found; current privilege posture requires security review |
| 20261122121406 | `backfill_existing_athlete_profiles` | Six sports members and three athlete profiles were observed at snapshot; row counts alone cannot prove backfill completeness | Exact original SQL and intended mapping not found |
| 20261122121506 | `specialist_audit_after_write` | Audit and updated-at functions/triggers exist on athlete, coach and referee profiles; six specialist-history rows observed | Exact original SQL not found; trigger body and coverage must be compared |
| 20261122170424 | `sports_sensitive_fields_phase1_copy` | `phone` and `birth_date` columns exist on both member and athlete-profile relations; no private-member table exists | Exact original SQL and copy semantics not found |

The five entries above must remain **source-recovery blockers**. Current live objects and function definitions can inform a new, clearly labelled forward migration proposal, but they cannot be used to fabricate or backdate original migration files.

### 9.2 Security blockers found during the same live review

These findings require a separate, narrowly scoped remediation proposal. No privileges or policies were changed during this audit.

1. **TRUNCATE privilege on specialist profile tables:** `has_table_privilege` returned `true` for role `authenticated` on `sports_coach_profiles`, `sports_referee_profiles`, and `sports_specialist_profile_history`. PostgreSQL TRUNCATE is not constrained by row-level security. This is a high-priority authorization blocker.
2. **Member-history table privileges:** `anon` and `authenticated` have table-level SELECT/UPDATE/DELETE/INSERT privileges reported by PostgreSQL privilege checks/catalog views. Current RLS policies are narrower, but the broad grants are unnecessary and create an avoidable exposure surface. FORCE RLS is false on this table.
3. **Specialist profile RLS bypass posture:** athlete, coach, referee and specialist-history tables have RLS enabled but FORCE RLS disabled. The profile tables have authenticated write privileges; the effective policies and ownership/bypass roles must be verified. Do not assume FORCE RLS alone fixes TRUNCATE.
4. **Core hard-delete posture:** the pending RBAC alignment migration intends to revoke authenticated DELETE on members, events and results, but those grants and delete policies remain live. This needs API compatibility review before any change.
5. **Sensitive-field duplication:** `sports_members` and `sports_athlete_profiles` both contain sensitive contact/date fields. The five historical source files do not establish exact copy direction, retention, or canonical ownership. Do not move or delete data until provenance and application reads are mapped.
6. **Public storage configuration:** no matching honors/sports storage bucket was found in the live bucket query; honors media access is not ready.

### 9.3 Immediate security acceptance tests

Before any security migration is proposed for production:
- Verify that `anon` and ordinary `authenticated` users cannot TRUNCATE, DELETE, UPDATE, INSERT, or SELECT protected specialist/history data beyond intended policies.
- Verify all table and column grants using `has_table_privilege`, `has_column_privilege`, `aclexplode`, and effective role membership.
- Test with non-owner roles, not only SQL editor/postgres owner.
- Verify policies, FORCE RLS, table ownership, SECURITY DEFINER function search paths, EXECUTE grants, and storage policies.
- Use synthetic fixtures in an isolated database; no production records or credentials as test data.

## 10. Branch integration and release gate update

The full PR inventory shows these open, unmerged workstreams:
- PR #19 — this master inventory and reconciliation document.
- PR #18 — athlete portal/auth foundation.
- PR #17 — athlete services and development dashboard.
- PR #16 — Ilam dashboard foundation and password recovery/reset pages.
- PR #15 — separate multi-domain Talent Marketplace proposal.
- PR #14 — live RLS/API role alignment.
- PR #13 — Platform Owner authorization foundation.
- PR #12 — Platform Owner governance documents.
- PR #11 — Volleyball federation operations workspace.
- PR #9 and PR #4 — architecture/module-factory documentation.

PR #10 and PR #5 are merged historical work; PR #10 contains the earlier 12-version migration recovery package and a documented history bridge. That bridge is test-only and must not be mistaken for production SQL provenance.

Recommended dependency order for later integration review:
1. Security/RBAC and canonical tenancy contract (PR #14 plus PR #13 review).
2. Shared core and sport module contract (PR #11 and existing Volleyball module history).
3. Athlete services/dashboard (PR #17), then athlete portal/auth (PR #18).
4. Public portal foundations: inquiry, publication, directory, honors, catalogue and facilities — after each migration source has passed isolated replay.
5. Marketplace PR #15 remains a separately scoped multi-domain capability until its identity, privacy, consent and financial contracts are approved.

This is an integration plan, not merge authorization. All PRs remain unmerged unless the user explicitly approves a specific merge.

## 11. Audit conclusion — 2026-11-24

The migration discrepancy is not a simple backlog of safe-to-run SQL:
- 20 repository migrations are absent from the live ledger.
- Several files have partial/overlapping effects already present under different names.
- The specialist subsystem has five ledger entries with no exact local source.
- Some profile and history objects are live, but their privilege model is not yet release-safe.
- Public honors, catalogue, facilities, public inquiry and Volleyball operational tables are not present in the live schema snapshot.
- The athlete self-service foundation is the only recent new schema group confirmed applied and security-scoped in the reviewed chain.

**No live migration, DDL, DML, seed, grant, policy, Auth, Storage, deployment, PR merge, or branch deletion is authorized or performed by this audit.**


## 12. Stage 1/2 execution addendum — 2026-11-24 14:58 UTC

### 12.1 Rechecked live ACL details

A fresh read-only catalog query confirmed the exact table-level ACL posture:

| Table | authenticated grants observed | RLS | Current policy boundary |
|---|---|---|---|
| `sports_coach_profiles` | SELECT, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | active tenant owner/admin manage |
| `sports_referee_profiles` | SELECT, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | active tenant owner/admin manage |
| `sports_specialist_profile_history` | SELECT, INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | enabled; FORCE off | admin SELECT and INSERT |
| `sports_member_history` | anon and authenticated have broad table-level privileges | enabled; FORCE off | authenticated admin SELECT and INSERT |

The first three tables are addressed by a narrowly scoped, proposal-only SQL artifact and isolated assertions in PR #20. No live grants, policies, or table state were changed. The separate `sports_member_history` issue is intentionally not patched by PR #20 because the intended append-only/trigger-mediated design depends on historical private-schema objects whose exact provenance and live presence are not yet established.

### 12.2 Stage 1/2 execution branch

A separate Draft PR was opened to keep the security proposal and integration work reviewable without changing the existing athlete portal chain:

- PR #20: [security hardening and integration gates](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/pull/20)
- Head branch: `chore/security-and-integration-gates-v1`
- Base branch: `feat/athlete-portal-auth-v1`
- Base SHA: `55e86be05863221dc2ede4d22d3cfef5047f2d3a`
- Head SHA at creation: `38e0a23d9873f4090856856c5065142da8b3e2af`
- Compare result: 5 commits ahead, 0 behind; no merge has occurred.
- Added proposal: `supabase/proposals/security_privilege_hardening_v1.sql` (not a migration and not applied to live Supabase).
- Added assertions: `tests/security-privilege-hardening-assertions.sql`.
- Added execution record: `docs/SECURITY_AND_BRANCH_INTEGRATION_EXECUTION_V1.md`.
- CI workflows now include the branch and the athlete-portal base branch, and the migration replay job applies the proposal only inside its ephemeral PostgreSQL service.

At the 14:58 UTC snapshot, PR #20 quality and migration-replay jobs had started but were still running. Their outcomes must be read back before calling the proposal verified.

### 12.3 Rechecked PR CI and integration blockers

| PR | Latest checked CI evidence | GitHub mergeability | Disposition |
|---|---|---|---|
| #20 | Quality and migration replay in progress at snapshot | mergeable true | Await both jobs and review |
| #19 | No check runs on current documentation head | mergeable true | Documentation/audit reference |
| #18 | Quality and migration replay previously passed | mergeable true | Keep after PR #17 in dependency order |
| #17 | Parent of PR #18; current head still requires fresh CI read before merge | mergeable true | Review before #18 |
| #16 | Quality and migration replay passed on recorded head | mergeable true | Independent main-based line; reconcile before stacking |
| #15 | Draft marketplace proposal; CI/head must be rechecked | mergeable true | Keep separately scoped |
| #14 | Quality and migration replay passed on recorded head | mergeable false | Resolve base/conflict state before integration |
| #13 | Migration replay failed at the Platform Owner global-access/audit/tenant-isolation assertion; earlier replay steps passed | mergeable false | Correct the failing authorization/test contract before integration |
| #11 | Quality and migration replay passed on recorded head | mergeable false | Resolve base/conflict state before integration |

A successful CI run does not override a branch conflict, and a mergeable branch does not establish security readiness. The PRs must be consolidated only after dependency and file-level review.

### 12.4 Current no-write and next gates

- No live DDL/DML, migration, seed, grant, policy, Auth, or Storage operation was performed during this execution.
- No PR was merged, no branch was deleted or force-pushed, and no deployment was started.
- Do not bulk-apply the 20 pending migrations or fabricate the five missing historical sources.
- First finish PR #20's isolated tests. Then resolve PR #13's failed integration assertion and the non-mergeable states of PR #14/#11. Reconcile PR #16 with the canonical product baseline. Only then prepare a single integration candidate from the PR #17 → #18 dependency chain.


## 11. Read-only live recheck — 2026-11-24 17:21 UTC+3

The correct connected Supabase project `megbqtoihsuouiaxpifl` was rechecked. The live ledger remains at 21 versions; the five unmatched historical versions and twenty repository-only migration files remain unchanged. No SQL, migration, grant, policy, Auth, Storage, or data mutation was performed.

### 11.1 Current security observations

- `authenticated` retains table-level `TRUNCATE` on `sports_coach_profiles`, `sports_referee_profiles`, and `sports_specialist_profile_history`.
- `anon` and `authenticated` retain broad table-level privileges on `sports_member_history`, including `MAINTAIN`; RLS is enabled and FORCE RLS is not enabled.
- `authenticated` retains table-level `DELETE` on `sports_members`, `sports_events`, and `sports_results`. The policies and application call sites must be reviewed before changing these grants.
- Security Advisor reports three RLS-enabled/no-policy tables: `data_bank`, `finance_ledger`, and `monetization_opportunities`. These currently fail closed at the row-policy layer; do not add permissive policies without a documented access contract.
- Auth leaked-password protection is disabled and requires a separate Auth configuration decision.

### 11.2 Current performance observations

Performance Advisor reports eight foreign-key constraints without covering indexes and five unused indexes. These are candidates for query-plan review; do not create or drop indexes solely from advisor output. Confirm workload, index definitions, and write overhead first.

### 11.3 Release and staging evidence

The Netlify project `mtx-sportsos-staging` currently has a READY deploy preview from `feat/ilam-sports-dashboard-foundation-v1`, commit `5a0cce0740e579c3bf582b954449f208123bc968` (PR #16). This is not the complete candidate containing the later athlete services, athlete portal, and security integration chain. No deploy was initiated during this audit.

### 11.4 Migration source recovery

Exact GitHub commit-history lookups by the five missing migration file paths returned no commits in this repository. The original SQL remains unrecovered from the available GitHub source. Do not recreate files with the historical version identifiers. Recover from a verifiable external artifact/backup or prepare a separately reviewed forward reconciliation from a fresh read-only schema and privilege snapshot.


## 13. Unified integration candidate reconciliation — 2026-11-24 20:22 UTC

This addendum supersedes earlier branch-status snapshots where they differ; the earlier sections remain historical audit evidence.

### 13.1 Integrated code scope prepared for review

The unified candidate combines the athlete-services dashboard, athlete self-service portal, security/integration proposal, public website, Hall of Fame, and the master inventory reference. These remain modules of one Sports OS application and share the same tenant-aware core.

### 13.2 Migration inventory re-count

- Repository migration files in the candidate tree: **39**.
- Versions present in the live Supabase migration ledger: **21**.
- Exact version matches: **16**.
- Repository migration files not recorded in the live ledger: **23**.
- Live ledger versions without a matching repository source: **5**.

The five source-recovery entries remain unresolved. Their historical SQL must not be fabricated or backdated. The three public/Hall-of-Fame, tenant-hierarchy, and FK-index migrations remain candidate-only until each is reconciled and separately approved for live application.

### 13.3 Current automated verification

- PR #17: CI and isolated migration replay passed on the reconciled head.
- PR #18: CI and isolated migration replay passed on the reconciled head.
- PR #19: documentation CI passed on the reconciled head.
- PR #20: the initial security replay passed before the member-history assertion was added; a later run exposed a missing explicit SELECT/INSERT grant in the isolated fixture. The proposal now explicitly preserves those intended tenant-admin grants, and a fresh replay is running. Do not mark this gate passed until its latest run succeeds.
- PR #23: CI and isolated migration replay passed on its original head; its branch still requires integration with the athlete-portal/security line.

### 13.4 Remaining operational gates

- The proposal-only ACL changes have not been applied to live Supabase.
- The five historical migration sources still require verifiable recovery or a separately reviewed forward-reconciliation plan.
- Data API exposure for the self-service tables and server-only Netlify environment variables still require read-back verification.
- Synthetic athlete-account browser E2E, role matrix tests, and staging acceptance remain outstanding.
- No live migration, production deployment, or PR merge is performed by this candidate preparation.


### 13.5 Operational read-back — 2026-11-24 20:26 UTC

- Unified PR #24 is open as Draft and currently mergeable. Its integrated head passed the full CI workflow (TypeScript, ESLint, application tests, production dependency audit, and production build) and the complete isolated PostgreSQL replay, including member-history ACL, Hall of Fame, tenant hierarchy, and FK-index assertions.
- PR #20's corrected security proposal also passed the isolated replay after preserving SELECT-only authenticated access to member history. The earlier failing attempts are retained as diagnostic history, not treated as the current result.
- The Netlify staging site currently has a ready deploy for the older feat/ilam-sports-dashboard-foundation-v1 branch; no deploy for the unified candidate branch was found in the latest deploy list.
- Site-level and team-level environment-variable read-back found no SUPABASE_SERVICE_ROLE_KEY in either the staging or primary Netlify account. The server-side athlete-account linking API therefore cannot be considered operational until this key is added as a secret to the appropriate server runtime/functions context. Never place it in a NEXT_PUBLIC_* variable or browser scope.
- The public Data API exposure setting for the newly introduced self-service tables still requires dashboard-level verification. RLS and table grants were inspected separately; API exposure is a distinct control.
- PR #24 remains Draft. No production merge, live ACL change, live migration, or deployment has occurred.


## 14. Finalization checkpoint — 2026-11-25 09:00 +03:30

This section is the latest read-only reconciliation and supersedes earlier migration-count estimates in sections 13.2 and 13.5.

### 14.1 Exact migration ledger comparison

A fresh enumeration of the unified candidate tree and the live Supabase migration ledger produced:

- SQL migration files in the unified candidate repository: **39**.
- Versions in the live Supabase migration ledger: **21**.
- Exact version matches: **16**.
- Repository versions not present in the live ledger: **23**.
- Live versions whose source file is absent from the candidate repository: **5**.

The 23 candidate-only migrations are not assumed safe to apply merely because isolated replay passes. Each requires ordered schema/privilege drift comparison against the live database before any application. The five missing live sources remain unrecovered.

### 14.2 Recovery-source search

The recovery/migration-history-reconciliation-v1 branch was inspected. It contains migration replay fixtures and restored source for other historical migrations, but none of the five missing versioned SQL files. Exact-version searches across the accessible repository code and commit search returned no source for those five versions. Do not reconstruct or backdate their SQL.

### 14.3 Current candidate checks

- Unified PR #24 remains Draft, open, and mergeable against feat/sports-os-complete-product-v1.
- On head 902afda795615ca3f6cc9942383178b05b6fa6ea, CI completed successfully: TypeScript, ESLint, tenant authorization tests, dependency audit, and production build.
- On the same candidate head, isolated PostgreSQL replay and all configured security/schema assertions completed successfully.
- Netlify staging still has only a ready deploy for the older feat/ilam-sports-dashboard-foundation-v1 branch; no unified-candidate deploy was found.
- The Netlify staging site and team environment read-back still show no SUPABASE_SERVICE_ROLE_KEY.
- Supabase project megbqtoihsuouiaxpifl is ACTIVE_HEALTHY. No development branches exist. The two self-service tables' Data API exposure configuration remains unverified through the platform settings surface.

### 14.4 Safe execution boundary

No live Supabase migration, grant/policy change, Auth configuration change, Netlify secret write, staging deployment, PR merge, or production release was performed. These operations remain blocked until their specific prerequisites and approval are present. The isolated replay is evidence of candidate consistency only, not proof of live-database readiness.


### 13.6 Authoritative migration source reconciliation — 2026-11-25

A fresh comparison was performed against the live Supabase migration ledger for project `megbqtoihsuouiaxpifl` and the complete tree of the unified candidate at `902afda795615ca3f6cc9942383178b05b6fa6ea`.

- Candidate repository SQL migration files: **39**.
- Live Supabase ledger entries: **21**.
- Exact version matches: **16**.
- Live ledger entries with no SQL source in the candidate tree: **5**.
- Candidate migration files whose version is not present in the live ledger: **23**.

The five missing historical sources are exactly:

| Version | Ledger name | Recovery status |
|---|---|---|
| `20261122121039` | `specialist_information_banks` | Source not found in candidate or inspected recovery branch |
| `20261122121217` | `specialist_bank_privilege_hardening` | Source not found in candidate or inspected recovery branch |
| `20261122121406` | `backfill_existing_athlete_profiles` | Source not found; a local-device recovery archive was previously requested but not received/verified |
| `20261122121506` | `specialist_audit_after_write` | Source not found in candidate or inspected recovery branch |
| `20261122170424` | `sports_sensitive_fields_phase1_copy` | Source not found in candidate or inspected recovery branch |

The branch `recovery/migration-history-reconciliation-v1` contains 16 historical migration files and those sources are already present in the unified candidate. It does **not** recover any of the five versions above. Do not generate replacement SQL under these historical version identifiers, and do not apply new migrations to the live project until the missing source/semantics have been recovered or a separately reviewed forward-only reconciliation plan has been approved.

The 23 candidate-only migration files also require ordered review against the live schema and ledger before any deployment. A filename or a passing isolated replay does not prove that the migration is safe to apply to the live project.

### 13.7 Next operational acceptance gates

1. Recover the exact five SQL files from a trusted local/archive source and verify their checksums and contents against the live schema effects where possible.
2. Reconcile the 23 candidate-only migrations by dependency order, schema diff, and explicit idempotency/rollback analysis.
3. Add the missing server-side service-role secret directly in the Netlify project/team secret store; never expose it through a browser or `NEXT_PUBLIC_*` variable. Verify only its presence and runtime connectivity, not its value.
4. Verify Data API exposure independently from RLS/table grants for each new public-facing table.
5. Deploy the unified candidate to staging, run browser-based tests for tenant separation, role permissions, athlete self-service, public publication consent, and Hall of Fame, then record evidence.
6. Only after all gates pass, request/perform the separately authorized merge and production release. No live migration or production deployment is implied by this register.


### 14.5 Read-only live schema existence check

A read-only catalog query checked the public-schema objects targeted by the pending volleyball, public directory/inquiry/announcement, honors, catalogue, facility, federation, member-private and booking migrations. All 26 distinct target table names checked were absent from the live public schema at the time of inspection; therefore these feature migrations are genuinely unapplied on the connected live project, not merely missing from its migration ledger. This reinforces the block on treating the unified candidate as operational or applying the migrations without the missing historical-source reconciliation and a reviewed rollout plan.

The live Sports OS foundation tables remain a separate set and were not modified by this check. No live DDL or data mutation was performed.


### 13.8 Latest CI and live security read-back — 2026-11-25

**Unified candidate head:** `96718f341457d858d14d25143d3aade3616c29d9`.

- Latest GitHub CI completed successfully: TypeScript, ESLint, tenant/competition tests, production dependency audit, and production build.
- Latest isolated PostgreSQL migration/security replay completed successfully, including the synthetic specialist ACL fixture, member-history read-only assertions, Hall of Fame schema assertions, tenant hierarchy/cycle prevention, and seven replayable FK-index assertions.
- PR #24 remains Draft and mergeable; candidate is 317 commits ahead of `main` and 0 behind. It is not merged or deployed.
- Current live ledger re-count remains 21 entries; candidate tree contains 39 migration files, with 16 exact version matches, 5 live versions missing their original source, and 23 candidate-only versions. Do not run all candidate-only migrations as a batch.

**Read-only live security findings (sports tables only):**

- RLS is enabled on all 12 inspected `sports_*` tables and each has at least one policy.
- FORCE RLS is not enabled on five existing tables: `sports_athlete_profiles`, `sports_coach_profiles`, `sports_member_history`, `sports_referee_profiles`, and `sports_specialist_profile_history`. This is defense-in-depth work requiring trigger/owner behavior review before any live change.
- The security proposal removes authenticated TRUNCATE on specialist profile tables and limits member-history access to SELECT only; the proposal and assertions passed in isolated replay but have not been applied to live Supabase.
- Performance Advisor reports eight unindexed foreign keys across self-service/member-history tables and specialist-profile history. The candidate migration covers seven indexes whose table definitions are in the replayable chain; the eighth specialist-history index remains deferred because the exact source table migration is among the five unrecovered historical sources.
- Five unused-index notices are informational and require workload observation before any removal.
- Supabase Auth leaked-password protection is currently disabled (WARN). Enablement is a separate Auth configuration change and has not been performed.

**Netlify staging read-back:**

- Staging site: `mtx-sportsos-staging`; latest ready deploy still points to `feat/ilam-sports-dashboard-foundation-v1`, not the unified candidate.
- The site-level environment-variable list was empty; team-level lookup found no `SUPABASE_SERVICE_ROLE_KEY`, `SPORTS_PUBLIC_TENANT_SLUG`, or Supabase public URL/key variables.
- An attempt to create the non-secret staging variables through the connected Netlify integration returned HTTP 422; no variable write was confirmed. Do not assume those values were saved.
- The app expects `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`), `SPORTS_PUBLIC_TENANT_SLUG`, and a server-only `SUPABASE_SERVICE_ROLE_KEY`. The first three can be set as non-secret values; the service-role key must be created as a secret with Functions/Runtime access and must never use a `NEXT_PUBLIC_*` name.
- Data API schema exposure still requires explicit Dashboard verification; RLS and grants do not by themselves prove Data API exposure.

**Release decision:** remain on the unified candidate. No live SQL, Auth setting, grants/policies, environment-variable write, merge, or deployment was completed in this read-back. The next gates are recovery of the five original SQL files, reconciliation of 23 candidate-only migrations, successful Netlify staging configuration, and end-to-end browser acceptance.


### 13.9 Live schema readiness for the public portal — 2026-11-25

Read-only catalog checks against the correct live Supabase project confirm:

- The active parent tenant `ilam-sports-board` exists with the expected ID and status.
- The athlete self-service tables `sports_member_accounts` and `sports_membership_renewal_requests` exist in live Supabase.
- The live database does **not** yet contain `sports_hall_of_fame`, `sports_public_announcements`, or `sports_tenant_hierarchy`.
- The public RPCs expected by `app/api/public/sports-feed/route.ts` — `get_public_sports_feed`, `get_public_sports_announcements`, `get_public_sports_directory`, and `get_public_sports_honors` — are not present in the live `public` schema.

Therefore the current public website and Hall of Fame code can pass build and isolated replay while still not being operational against the live database. They remain blocked on the reviewed migration rollout and server environment configuration. Do not report the public feed, announcement service, hierarchy, or Hall of Fame as live until catalog read-back and real endpoint tests confirm them.


### 13.10 Exhaustive repository branch search for historical sources — 2026-11-25

All 29 branches returned by the repository branch inventory were scanned by their exact commit trees for the five missing version prefixes. None of the five files was present in any scanned branch. GitHub repository code search for each of the five exact version identifiers also returned no result. The dedicated recovery branch contains other historical migrations but not these five. The recovery gap is therefore not resolvable from the current GitHub repository refs; an external verified backup/archive or an explicitly reviewed forward-reconciliation design is required.


### 14.6 Live operational rollout and reconciliation update — 2026-11-25 (supersedes earlier point-in-time status above)

This section records the latest live changes and supersedes earlier statements in this document that the public schema, Hall of Fame, announcements, facility booking, or public APIs had not yet been applied.

**Live migration reconciliation**
- Connected Supabase project: `megbqtoihsuouiaxpifl`.
- Live migration ledger: 45 versions.
- Unified candidate SQL migration files: 44.
- Exact version matches: 40.
- Five live ledger versions still have no original source file in the repository: `20261122121039`, `20261122121217`, `20261122121406`, `20261122121506`, and `20261122170424`.
- Four candidate-only migrations remain and are intentionally not applied: tenant/security alignment, member-history hardening, volleyball operational module, and member-history audit/private-grant reconciliation. Their dependency chain relies on the unrecovered historical sources and/or the missing `private.has_active_tenant_role` and `sports_member_private` objects.
- Twenty-four additive forward migrations were applied with source files aligned to their actual live ledger versions. No historical version was fabricated or overwritten.
- The FK index on `sports_specialist_profile_history.changed_by` exists in live Supabase. Its migration uses a conditional guard in isolated replay because the exact historical table source is not present in that replay chain.

**Live schema and endpoint prerequisites now present**
- Hall of Fame table with consent and guardian-consent checks, tenant-bound private file paths, RLS, manager-only writes, approved-only public reads, and private Storage.
- Tenant hierarchy columns and cycle-prevention trigger; a rollback-contained cycle test left no parent links behind.
- Public feed, announcement, directory, inquiry, and honors RPCs.
- Canonical sports catalogue and catalogue references for members, events, inquiries, directory entries, and honors.
- Public inquiry review workflow with manager-only decisions and audit history.
- Facility inventory, conflict-safe bookings, append-only booking audit, federation directory, public facility inquiry intake, weekly operating hours, closure blocks, and public availability RPCs.
- Public Storage bucket remains private; approved image reads are policy-gated, and PDF evidence is allowed only through the authenticated manager upload path.
- RBAC contract now denies hard DELETE on members, events, and results; supported workflows use status changes.

**Read-back and test evidence**
- Catalog read-back confirms all new public/facility/Hall of Fame tables and functions exist.
- Public feed, announcements, directory, honors, and facility-list functions execute and currently return zero records; no public content has been fabricated.
- Canonical public sports catalogue returns two initial entries: football and volleyball.
- Hall of Fame access read-back confirms anon can select public display fields but cannot select document paths; authenticated managers have only the required column grants and no hard-delete privilege.
- Storage read-back confirms private bucket, PDF allowlist, anon object SELECT grant gated by RLS policy, and authenticated manager upload grant.
- Facility hours, blocks, booking, federation, and public facility inquiry objects/functions exist.
- The tenant-cycle test failed safely inside a nested transaction and left zero persisted parent links.

**Application changes**
- Hall of Fame public reads now use a cookie-free public Supabase client; manager list/create/approve/upload operations use the authenticated tenant client and database RLS. This removes the service-role key dependency from the Hall of Fame feature itself. The shared admin helper remains in the repository pending a whole-repository usage audit; do not infer that no other feature uses it.
- Primary Netlify site now has `SPORTS_PUBLIC_TENANT_SLUG=ilam-sports-board`; existing Supabase public URL and publishable key were read back. The primary site still has no unified-branch deployment.
- No Production deploy or PR merge has occurred.

**Remaining blockers**
1. Recover the exact five historical SQL sources from a trusted external archive and verify their contents/checksums. Do not synthesize replacements under those historical versions.
2. Keep the four dependent candidate migrations blocked until their prerequisites are recovered and their full security effects are reviewed.
3. Re-run the latest CI after the guarded specialist-index change and the Hall of Fame RLS/client refactor; the current run is not yet confirmed green.
4. Complete staging deployment and browser-based end-to-end tests for public pages, manager authentication, athlete self-service, facility booking, Hall of Fame moderation, and storage.
5. Populate real announcements, events, results, directory entries, facilities, and honors through authorized managers; the APIs are structurally present but their current public result sets are empty.
6. Verify the public Data API exposure settings in Supabase Dashboard independently of SQL grants and RLS.
7. Only after all acceptance gates pass, move PR #24 out of Draft and perform the separately authorized merge/production release.

**Release status:** the live database has materially advanced and the core public/facility/Hall of Fame schema is present, but the full product is not yet accepted as production-operational. PR #24 remains unmerged and no Production deployment has been made.


### 14.7 Final Hall of Fame access correction and latest ledger — 2026-11-25

A role-level read-back found that the initial public Hall of Fame RLS policy queried `sports_tenants` directly, which anonymous users cannot select. This was corrected with a narrow SECURITY DEFINER predicate, `public.is_active_sports_tenant(uuid)`, and the public table policy remains anon-only. The public API now uses a cookie-free anon client so a signed-in non-manager does not accidentally switch the public request to the authenticated role. Manager operations use the authenticated tenant client and RLS.

- Anonymous SELECT of public Hall of Fame display columns now succeeds; `document_url` remains unavailable to anon.
- Authenticated manager column grants are limited to the fields needed for moderation; hard DELETE remains unavailable.
- Private Storage read policy checks both legacy public honors and approved Hall of Fame image paths. Document paths are never exposed by the public image policy.
- The tenant-scoped RLS read-back ran without permission errors for anonymous and authenticated-manager roles; both result sets are currently empty because no approved records exist.

**Latest exact reconciliation at commit `28547b6cc5d85cacc94abe330000f7a0678b67d8`:**
- Live migration ledger: 46 versions.
- Candidate migration SQL files: 45.
- Exact version matches: 41.
- Five unrecovered live source versions remain unchanged.
- Four candidate-only migrations remain intentionally blocked on the missing historical/security chain.
- Twenty-five additive forward migrations have now been applied and their source versions recorded in the unified branch.

**Netlify environment read-back:** both primary and staging sites have the correct Supabase URL, publishable key, and `SPORTS_PUBLIC_TENANT_SLUG=ilam-sports-board`. Staging has these values in dev, branch-deploy, deploy-preview, and production contexts. Its latest ready deployment still points to `feat/ilam-sports-dashboard-foundation-v1`, not the unified candidate. The Hall of Fame feature no longer requires the service-role secret; the shared admin helper remains subject to a whole-repository usage audit.

**Latest CI:** the previous migration/security replay passed after the conditional specialist-index guard. New CI and migration replay runs were triggered for commit `28547b6cc5d85cacc94abe330000f7a0678b67d8` and are still in progress at this read-back. Do not call the latest commit green until both complete successfully.

**Release state:** PR #24 remains Draft and unmerged. No unified-branch staging deployment or production deployment has occurred.


### 14.8 Security-lint hardening and latest migration replay correction — 2026-11-25

The latest live security-advisor read-back identified two avoidable patterns and they were corrected:

- Private trigger functions and internal read predicates are no longer callable through the public function surface. RLS/Storage policies call narrowly granted functions in the private schema; public helper wrappers were removed.
- Trigger functions for facility booking/block overlap and internal audit/timezone checks have EXECUTE revoked from anon/authenticated. Rollback-contained live tests confirmed facility-block audit triggers and tenant-cycle prevention still execute.
- Duplicate permissive SELECT policies on facilities and federation directory were split into SELECT versus INSERT/UPDATE policies.
- Explicit service-role SELECT policies were added to the two server-only audit tables. No ordinary role received access.
- Security Advisor now reports no Sports OS table under the RLS-enabled/no-policy finding; the three remaining findings are unrelated legacy tables: data_bank, finance_ledger, and monetization_opportunities.
- Multiple-permissive-policy findings for facilities and federation directory are cleared.
- Remaining SECURITY DEFINER warnings correspond to deliberate public read/intake RPCs and the authenticated weekly-hours management RPC; their inputs, tenant checks, return fields, and search paths are constrained. Auth leaked-password protection remains a separate Supabase Auth setting warning.
- Performance Advisor reports 36 unindexed foreign keys and 43 unused-index notices. These are informational/performance work; avoid adding every possible index before real workload evidence. Prioritize based on actual query plans and table growth.

**Latest exact reconciliation at commit `85600148a93d476231ef0eb20aa9e41ae55f2300`:**
- Live migration ledger: 48 versions.
- Candidate migration SQL files: 47.
- Exact version matches: 43.
- Five unrecovered historical live source versions remain.
- Four candidate-only historical/security migrations remain blocked pending source recovery.
- Twenty-seven additive forward migrations have been applied and their versioned SQL files are represented in the unified branch.

**CI correction:** the first replay after security-lint hardening failed because a broad revoke also removed the authenticated grant on the synthetic `private.has_active_tenant_role` test helper. The migration was narrowed to revoke only known trigger functions, and a conditional forward reconciliation preserves the helper's authenticated-only grant when that historical helper exists. The latest CI and replay must complete again before the branch is declared green.


### 14.9 CI green and application-route inventory — 2026-11-25

At commit `caea730c09d06cdfa1a5f98c579bb00feb915969`:
- GitHub Actions quality CI completed successfully: TypeScript, ESLint, tenant authorization/volleyball tests, dependency audit, and production build all passed.
- Migration replay and security integration completed successfully, including specialist ACL boundary checks, privacy/tenant isolation, public facility intake, volleyball integration, Hall of Fame schema controls, tenant hierarchy, and FK index assertions.
- The latest replay now tests the private honors image-read guard rather than the removed public helper; public and private helper boundaries are consistent with the live schema.

**Application routes reviewed**
- Internal management screens are present for announcements, facilities/bookings, club/facility directory, public membership inquiries, publication, honors, Hall of Fame, talent development, and reports.
- Public-facing routes are present for the portal, public sports feed, directory/facilities, and Hall of Fame.
- The corresponding API handlers use authenticated tenant context for management; the Hall of Fame public endpoint uses a cookie-free anonymous client and approved-only RLS.
- Public API read-back and anon-role SQL checks passed. Current public result sets remain empty until managers enter and approve real content.

**Important qualification:** both CI workflows are green for this commit, but this does not resolve the five unrecovered historical source files, the four intentionally deferred migrations, Data API exposure setting, Auth leaked-password setting, or staging deployment branch. PR #24 remains Draft and no release was made.


### 14.10 Staging preview deployment — 2026-11-25

- Created preview-only PR #25 from `integration/sports-os-unified-v1` to the Ilam staging baseline. Its title/body explicitly say DO NOT MERGE; it exists only to trigger the Netlify Deploy Preview.
- Netlify staging deploy `6b06b08a57ece8e037151b35` completed with state `ready` for commit `90ade33d5550663ecc9c4c886e06ece1fdba4096`.
- Preview URL: `https://deploy-preview-25--mtx-sportsos-staging.netlify.app`.
- Netlify reports one Next.js server handler and one edge function deployed, with no deploy error.
- The browser/web inspection tool could not fetch the preview URL or screenshot, so a visual/browser smoke test is not yet recorded. Use the ready preview for manual end-to-end checks.
- PR #25 is not mergeable and must not be merged. Canonical PR #24 remains Draft, mergeable, and unmerged. No Production deployment occurred.


### 14.11 Latest staging preview and CI confirmation — 2026-11-25

For the current unified branch head `68efb18ef4dac67d9bc0aa9aceeb1a12a588fcb1`:
- Quality CI completed successfully.
- Migration replay/security integration completed successfully.
- Netlify staging Deploy Preview #25 completed with state `ready` for this same commit.
- Current preview URL: `https://6b06b0efd7f5d6618d809450--mtx-sportsos-staging.netlify.app/`.
- Netlify reports the Next.js server handler and edge function deployed with no deploy error.
- The web inspection tool cannot access the Netlify preview host, so visual browser smoke testing remains a manual acceptance step. The ready preview is available to the project owner.
- PR #25 remains a preview-only, non-mergeable PR with an explicit DO NOT MERGE instruction. PR #24 remains the canonical Draft integration PR. No production release has occurred.


### 14.12 Latest documentation head CI and preview — 2026-11-25

- Current branch head: `a8caadbe6815dfd3a2d55329aaf863ee6fb1a736`.
- Both GitHub Actions workflows completed successfully for this head: quality CI and migration replay/security integration.
- Netlify staging Deploy Preview #25 is `ready` for this same head. Deploy ID: `6b06b1485a2e5e37e4b02a9c`.
- Latest preview permalink: `https://6b06b1485a2e5e37e4b02a9c--mtx-sportsos-staging.netlify.app/`.
- Netlify reports no deployment error; one Next.js server handler and one edge function are present.
- Browser inspection remains unverified because the web inspection service cannot access this Netlify host. The preview owner can open the link for manual smoke testing.
- No merge or Production deployment has occurred.

---

# 15. Unified execution baseline and gap register — 2026-11-29

**Authority:** This addendum is the current consolidated execution baseline for the product. It supersedes older point-in-time status statements in this file wherever dates, branch state, migration counts, or implementation evidence differ. Earlier snapshots remain historical evidence and must not be read as current runtime proof.

**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Working branch:** `security/parallel-hardening-prep-20261126`  
**Canonical review:** PR #37 — open, Draft, unmerged  
**Latest recorded branch commit before this addendum:** `ee5cd8e8fdf6a7f4de025a75de251c6bcf385c47`  
**Execution mode:** documentation consolidation only; no production mutation, merge, or deployment.

## 15.1 Consolidation rule — one source of truth per domain

This update consolidates the existing master inventory, end-to-end audit, dependency graph, migration sequence, live schema observations, and the newer shared operational contracts. It does not create another product inventory or duplicate domain specifications.

Use this file for:
- current product-level status and cross-domain gaps;
- implementation order and release gates;
- the distinction between live, repository, proposed, and unverified facts;
- ownership of follow-up work and the evidence required to close it.

Use the domain contracts listed below for detailed invariants. If a domain contract conflicts with an older proposal, the newer explicit reconciliation in §15.3 governs. No document alone authorizes executable changes.

## 15.2 Evidence vocabulary

Every capability must be tracked in separate dimensions; one dimension must never imply another:

1. **Requirement accepted** — product scope or policy has been approved.
2. **Designed** — a written contract or data model exists.
3. **Repository implemented** — code/migration/test source exists on a named branch.
4. **Database present** — exact object is verified in the live catalog or a disposable test database; identify which.
5. **Security enforced** — API authorization, RLS/grants, tenant isolation and privacy controls are verified together.
6. **Test executed** — named test ran against a stated commit and environment with recorded result.
7. **Runtime accepted** — browser/API workflows passed in a controlled staging environment.
8. **Operationally released** — separately authorized deployment and operational acceptance are evidenced.

Terms such as “complete”, “working”, “secure”, “tested”, and “ready” must identify the dimension and evidence. A source file, migration, mock screen, test file, successful deploy, or green unrelated workflow is not proof of end-to-end operation.

## 15.3 Canonical domain decisions now governing implementation

The following branch documents have been reviewed as one dependency set. Their detailed rules remain in their respective contracts; this section records their cross-domain consequences and resolves older conflicts.

| Domain | Current canonical rule | Implementation status |
|---|---|---|
| Tenant and member identity | Existing tenant core and `sports_members` remain the shared identity foundation | Live foundation; full security/runtime acceptance remains open |
| Event | Existing `sports_events` remains the canonical event record | Live; preserve existing API/publication behavior |
| Legacy member-event result | Existing `sports_results` remains an individual member-event result | Live; do not repurpose for team/match/multi-round results |
| Competition request | `sports_competition_registrations` is a request/review record, never a participant identity | Proposed; not in live catalog |
| Approved competition entry | `sports_competition_participants` is the sole canonical approved participant identity | Proposed; not in live catalog |
| Team competition detail | `sports_competition_teams`, if retained, is only a one-to-one team-detail adapter to a canonical participant | Design reconciliation; not an independent entrant |
| Team and membership | Shared team and temporal membership are common-core concepts; sport-specific data remains an extension | Proposed; not in live catalog |
| Schedule | One shared schedule/occurrence model must own schedule time; facility booking is a linked resource reservation, not a competing schedule | Contracted; runtime model not verified |
| Assignments | Team/competition/match assignments are scoped, temporal authorization grants; authority does not inherit automatically across resources | Contracted; generic tables not in live catalog |
| Attendance | Attendance is session- and typed-participant-scoped history; registration is not attendance | Contracted; no implementation or live attendance schema established |
| Notifications | Emit only from committed state through transactional outbox; delivery is at-least-once unless provider idempotency is proven | Contracted; no provider/runtime enablement established |
| Sport modules | Sport-specific details adapt shared IDs and preserve sport rules; they do not create competing master identities | Adapter/cutover design required |

### Supersession and compatibility

- Canonical competition participant identity is `sports_competition_participants`; do not create `sports_competition_entrants` as a second master.
- A team-detail row cannot own independent approval, participant identity, or lifecycle.
- Match, schedule, result and standings consumers must converge on the same canonical participant ID for competition entries.
- Legacy direct team-entry data must retain its true provenance. Never fabricate a registration, reviewer, approval timestamp, or audit event to satisfy a new schema.
- Existing `sports_events` and `sports_results` semantics are preserved. Competition matches/results are separate models.
- `sports_volleyball_match_officials` remains a compatibility source until an explicit lossless adapter contract is approved; do not silently merge its duty/status semantics into generic assignments.
- The prior migration sequence's generic competition-team proposal is subordinate to the participant source-reconciliation rule above.

### Domain contracts included in this consolidated baseline

- `COMPETITION_PARTICIPANT_IDENTITY_SOURCE_RECONCILIATION_2026-11-28.md`
- `COMPETITION_ENTRY_CARDINALITY_UNIQUENESS_AND_REENTRY_POLICY_2026-11-29.md`
- `COMPETITION_PARTICIPANT_LIFECYCLE_AND_IMMUTABLE_HISTORY_CONTRACT_2026-11-29.md`
- `COMPETITION_REGISTRATION_REVIEW_AND_DISCIPLINARY_AUTHORIZATION_CONTRACT_2026-11-29.md`
- `TEAM_ASSIGNMENT_AUTHORIZATION_CONTRACT.md`
- `SHARED_SPORTS_ASSIGNMENT_TEMPORAL_INTEGRITY_DELEGATION_AND_CONFLICT_CONTRACT_2026-11-29.md`
- `SHARED_SPORTS_SCHEDULING_CAPACITY_AND_RESOURCE_ALLOCATION_CONTRACT_2026-11-29.md`
- `SHARED_SPORTS_SCHEDULE_CHANGE_CANCELLATION_AND_NOTIFICATION_LIFECYCLE_CONTRACT_2026-11-29.md`
- `SHARED_SPORTS_PARTICIPANT_REGISTRATION_ATTENDANCE_AND_SESSION_CAPACITY_CONTRACT_2026-11-29.md`

These are design contracts, not claims that the proposed tables, APIs, policies, jobs, or providers exist in the live system.

## 15.4 Current verified baseline and unresolved evidence

### Repository and review state

- PR #37 is the active review surface for this hardening/documentation branch; it is open, Draft and unmerged.
- The PR file inventory last read back contained 88 changed paths.
- The attendance contract was committed as `ee5cd8e8fdf6a7f4de025a75de251c6bcf385c47`; its source was fetched back from the working branch.
- No merge or deployment is authorized by this consolidation.
- Historical PRs and preview-only branches must not be treated as the current release candidate without a fresh branch/commit comparison.

### Live database — read-only facts available for this baseline

- Supabase project `megbqtoihsuouiaxpifl`, PostgreSQL 17.11, region eu-west-1.
- The last verified migration ledger contained 49 entries; latest version `20261128051545`.
- The 2026-11-28 source audit counted 60 repository migration files against 49 live ledger entries. This count is a reconciliation starting point, not permission to apply the 11 unledgered files.
- The following generic competition/team/match/assignment tables are absent from the live public catalog: `sports_team_assignments`, `sports_competition_assignments`, `sports_teams`, `sports_team_members`, `sports_competitions`, and `sports_matches`.
- No `sports_volleyball_*` tables were present in the live catalog at the last check.
- Existing `sports_members`, `sports_events`, and `sports_results` are live. Their current schema and composite tenant references remain governed by the earlier live-schema reconciliation.
- The helper `private.has_active_tenant_role(uuid,text[])` was not present in the live catalog at the last check. Never assume an unledgered migration creates it.
- No live DDL, DML, ACL, policy, or migration write has been performed under this work sequence.

### CI, restore and hosting evidence

- The most recent reported GitHub Actions failures stopped before the first workflow step (`steps: null`, no execution logs). They do not prove a source-code test failure, but they also provide no successful test/build/replay evidence.
- The repository contains test sources, including assignment authorization and privacy contracts; recent execution of those tests is not verified.
- PostgreSQL 17 restore from the available backup has not been proven. A dump listing is not a restore drill; Storage object completeness also remains unresolved.
- Required private-data encryption environment variables were not confirmed in the Netlify runtime; a previous environment write attempt returned HTTP 403 and made no change.
- No current browser E2E acceptance of the unified candidate is recorded.
- Therefore no claim of production readiness, full security acceptance, successful restore, or complete runtime behavior is permitted.

## 15.5 Integrated gap register — ordered by release risk

| Priority | Workstream | Current state | Required exit evidence | Gate |
|---|---|---|---|---|
| P0 | Migration source/ledger reconciliation | Repository and live ledger differ; historical dependencies remain sensitive | Exact source recovery/checksums, per-version catalog diff, dependency map, no fabricated historical SQL | Before any migration plan |
| P0 | Backup and recovery | Dump exists; PostgreSQL 17 restore and Storage reconciliation unproven | Isolated restore, schema/ledger/row-count checks, Storage object verification, documented recovery result | Before release |
| P0 | CI and reproducible verification | Recent runner allocation failed before steps; current source tests not proven | Successful quality workflow and full PostgreSQL 17 migration/security replay on exact candidate SHA | Before implementation acceptance |
| P0 | Private member data | Encryption code/RPC sources exist on branch; key configuration and live migration state are not confirmed | Key-management evidence, source/live schema parity, least-privilege ACL/RLS, authenticated positive/negative integration tests | Before private-data runtime |
| P0 | Tenant/RBAC enforcement | Tenant core exists; role matrix and route/policy parity are incomplete | Capability matrix covering every route, page, RPC and table; cross-tenant denial tests; stale tenant response tests | Before broad user rollout |
| P1 | Shared identity and operational schema | Team, competition, assignment and attendance contracts are designed but not live | Complete consumer inventory, approved policy decisions, additive schema design and disposable PG17 replay | After P0 foundations |
| P1 | Competition lifecycle | Request/participant/entry policy and history contracts are designed | Owner-approved cardinality, re-entry, legacy provenance, review/appeal and publication rules; transactional API tests | Before competition implementation |
| P1 | Schedule, capacity and attendance | Shared contracts define concurrency and audit invariants; no runtime proof | Canonical session identity, counting unit/reservation point, conflict/locking strategy, idempotency and correction tests | Before sessions go live |
| P1 | Assignment authorization | Temporal/delegation model is designed; generic live tables absent | Exact resource capabilities, role/capability mapping, conflict policy, assignment-scoped API/RLS parity tests | Before staff actions |
| P1 | Existing public/facility modules | Some code and database objects exist; E2E and current tenant/consent checks remain incomplete | Public/private field allowlists, publish/unpublish, booking conflict, role/tenant and browser acceptance | Before public launch |
| P2 | Athlete, coach and referee lifecycle | Member and specialist foundations exist; workflows remain partial | Deduplication, credential validity, profile correction, history, consent and manager workflow | Product completion |
| P2 | Teams and training programs | Shared model is designed; general operational implementation unverified | Team/group, temporal membership, assignments, session calendar and attendance built on shared core | Product completion |
| P2 | Finance, dues and receipts | Full tenant-scoped financial workflow not established | Ledger/accounting rules, approvals, reversals, reconciliation, receipt and audit tests | Separate financial acceptance |
| P2 | Insurance and restricted records | Full workflow not established | Minimal-data model, purpose/consent, strict role access, retention and access audit | Separate privacy acceptance |
| P2 | Courses, documents, correspondence, assets | Product scope exists; operational workflows unverified | Approved domain models and complete lifecycle/authorization tests | Product completion |
| P2 | Talent development and public honors | Some pages/APIs exist; lifecycle, evidence and publication acceptance incomplete | Verified-source scoring, consent/guardian controls, moderation and public projection tests | Product completion |
| P2 | Platform control plane and SaaS subscription | Introductory/partial surfaces only | Tenant lifecycle, plan/entitlement, billing, support delegation and audit contracts | Commercial release |
| P2 | Notifications and integrations | Outbox/consent contract exists; provider delivery not established | Provider-neutral outbox, delivery log, opt-out, retries, dead-letter and webhook/API controls | Before external messaging |
| P2 | UX, accessibility and mobile | RTL/responsive source exists; device/browser acceptance unverified | Real-device RTL, keyboard, screen-reader, form and browser tests | Before public acceptance |

## 15.6 One integrated implementation order

Do not implement the product in parallel feature silos. Follow this dependency order and require the exit evidence before advancing:

1. **Evidence freeze:** capture exact candidate SHA, full repository inventory, live migration ledger/catalog, API/RPC/trigger/view/job/policy consumers, hosting settings and existing test results. Keep live access read-only.
2. **Recoverability:** restore the trusted backup into disposable PostgreSQL 17, reconcile schema and ledger, and account for Storage objects. If restore cannot be proven, stop release work that depends on migration/backfill.
3. **Security foundation:** reconcile principal, tenant membership, role/capability matrix, helper functions, RLS, grants, server-side authorization, private-data key management and stale-tenant state handling.
4. **Shared identity:** implement only after source/consumer closure: shared teams and temporal memberships, competition identity, categories/rules, registration and canonical participant, with legacy provenance handled explicitly.
5. **Operational authorization:** temporal team/competition/match assignments, delegation ceiling, separation of duties and assignment-scoped API/RLS parity.
6. **Schedule and sessions:** one canonical occurrence model; resource reservations, capacity policy, participant allocations, attendance and append-only correction history.
7. **Competition operations:** matches, participant references, lineups, officials adapter, results, approvals, standings and immutable audit.
8. **Sport adapters:** adapt volleyball and any other sport to shared identities without duplicate masters or destructive legacy rewrites.
9. **Business operations:** athlete/specialist lifecycle, clubs, courses, finance/dues, insurance, documents, assets, notifications and talent development.
10. **Public and personal portals:** role-aware internal navigation, athlete self-service, family/guardian access, public publication allowlists, reports and exports.
11. **Acceptance and release:** full isolated migration replay, security/concurrency/privacy tests, browser E2E, recovery drill, staging acceptance, then separate explicit approvals for merge and deployment.

A dependency failure blocks downstream implementation; it must not be bypassed by creating a parallel table, duplicate workflow, temporary broad permission, or fabricated legacy record.

## 15.7 Required product-owner decisions — only those not already settled

Do not reopen decisions already fixed in the domain contracts. The remaining policy choices that block executable behavior must be collected once in a single decision log before DDL/API/UI work:

- Confirm the proposed competition-entry MVP defaults: duplicate active entry scope, category behavior, multiple squads and re-entry.
- Resolve legacy direct team-entry provenance without synthetic registration or approval history.
- For each session type, select the canonical session parent/occurrence, typed enrolment identity, capacity unit, reservation point, waitlist rules, attendance windows and correction/review thresholds.
- Approve the exact capability matrix for owner/admin/referee/coach/staff/member and any resource-scoped assignments; role labels alone are not grants.
- Confirm retention, guardian verification and consent scope for minors and sensitive attendance/private records.
- Confirm which product domains are required for the first operational release versus later commercial phases.

All other technical design choices should be made from evidence and the contracts, not repeatedly sent back as broad preference questions.

## 15.8 Definition of operational completion

The Sports OS is not operationally complete until all of the following are evidenced on one identified release candidate:

- canonical data model and migration ledger are reconciled;
- no unresolved source-history dependency is silently bypassed;
- tenant isolation is verified across database, APIs, files, reports, search and exports;
- every action has an explicit server-side capability and resource scope;
- core member, team, competition, schedule, attendance and result workflows pass positive and negative tests;
- public and private projections enforce publication, consent and data-minimization rules;
- full migration replay and automated quality checks pass on the exact candidate SHA;
- backup restore and Storage recovery are demonstrated;
- real browser workflows pass on staging for internal users, athletes, guardians and public visitors;
- operational monitoring, audit, recovery ownership and support procedures are ready;
- merge and deployment are separately authorized and read-back verified.

Until then, report the product as an evolving implementation candidate, not as a production-ready sports management system.

## 15.9 Execution boundary for this consolidation

This addendum consolidates existing evidence and contracts. It does not:
- create or apply any migration, table, index, trigger, RPC, RLS policy or grant;
- change live data, Auth, Storage, secrets or hosting configuration;
- claim tests, build, migration replay, restore or browser acceptance;
- merge PR #37, close other PRs, or deploy any environment.

The next engineering action after this baseline is **P0 evidence closure**, starting with exact candidate/branch read-back and the isolated PostgreSQL 17 restore/reconciliation gate. Do not create another general inventory or another duplicate domain contract.

## 15.10 P0 read-only migration and live-catalog reconciliation — 2026-11-29

This is a fresh read-only connector read-back performed after the unified baseline was committed. It supersedes earlier approximate migration counts in this document where they differ.

### Exact migration-version comparison

- Repository path inspected: `supabase/migrations/` on `security/parallel-hardening-prep-20261126`.
- SQL migration files found: **60**.
- Live Supabase migration ledger entries: **49**.
- Exact 14-digit version matches: **49**.
- Live-ledger versions with no same-version repository filename: **0**.
- Repository migration files whose version is not in the live ledger: **11**.

The eleven repository-only candidates are:

| Version | Candidate file | Initial classification |
|---|---|---|
| 20261119120000 | `sports_tenant_security_alignment.sql` | Historical security/role alignment; introduces the tenant-role helper used by dependent policies |
| 20261119150000 | `sports_member_history_hardening.sql` | Depends on the preceding helper and the reconciled member-history table |
| 20261119180000 | `010_volleyball_operational_module.sql` | Sport-specific operational module; broad schema/API/RLS surface; requires separate adapter and security review |
| 20261119200000 | `016_member_history_audit_and_private_grant_revoke.sql` | Depends on earlier member-history and volleyball-era chain; contains broad ACL and trigger changes |
| 20261128110000 | `member_history_acl_and_encrypted_private_sidecar.sql` | Newer encrypted private-data foundation and ACL changes |
| 20261128133000 | `member_private_authenticated_write_rpc.sql` | Depends on private sidecar and tenant authorization helper |
| 20261128150000 | `member_private_service_role_minimal_acl.sql` | Least-privilege service-role changes |
| 20261128170000 | `specialist_profile_audit_private_redaction.sql` | Specialist history redaction behavior |
| 20261128183000 | `create_specialist_encrypted_atomic_rpc.sql` | Atomic specialist create RPC; depends on encrypted envelope and specialist schema |
| 20261128190000 | `update_specialist_encrypted_atomic_rpc.sql` | Atomic specialist update RPC; depends on encrypted envelope and specialist schema |
| 20261128195000 | `specialist_private_column_acl_hardening.sql` | Final specialist column ACL boundary in this candidate chain |

**Interpretation:** the ledger is not missing a versioned source file by filename. However, version/name parity does not prove byte-for-byte provenance against the original SQL that was historically applied. The four 2026-11-19 candidates form an older security/volleyball dependency chain; the seven 2026-11-28 candidates form a later encrypted-private-data hardening chain. They are not approved for live application merely because their filenames are newer or their SQL is present.

### Fresh live public-catalog read-back

- All **30** public tables whose names begin with `sports_` were returned with RLS enabled.
- This is only an RLS-enabled flag inventory. It does **not** prove that each table has correct policies, grants, column privileges, function boundaries, or API-level authorization.
- The live catalog continues to show the core tenant/member/event/result and public/facility/specialist foundations.
- The proposed shared team/competition/assignment/attendance objects remain outside the verified live catalog; no evidence from this read-back authorizes creating them.
- The live migration ledger's latest version remains `20261128051545`.

### CI read-back for the consolidated-baseline commit

For commit `95e3c5886880b2998c56cb8fce00f860ddbb4569`, both PR-triggered workflows completed with failure:
- Quality workflow run `46192571602`: job `quality`, conclusion `failure`, with `steps: null`.
- Migration replay workflow run `46192571579`: job `migration-replay`, conclusion `failure`, with `steps: null`.

No job steps or logs were exposed by the connector read-back. Therefore the result is **runner/job execution unavailable or unobserved**, not a demonstrated source-code test failure and not a successful verification. Do not label this commit CI-green.

### P0 decision

1. Keep all eleven repository-only migrations unapplied.
2. Do not reconstruct or rewrite historical migration files under existing version identifiers.
3. Recover and verify original migration provenance/checksums from a trusted archive where required; filename/version parity alone is insufficient.
4. Review each of the four 2026-11-19 candidates as a dependency chain, with special attention to broad grants, destructive privilege changes, legacy volleyball semantics and prerequisites.
5. Review the seven 2026-11-28 encrypted-private-data candidates as a separate ordered chain; validate every prerequisite, function signature, role grant, trigger and rollback/replay behavior in an isolated PostgreSQL 17 environment.
6. Keep live Supabase access read-only. No DDL, DML, ACL, migration, secret, Auth, or Storage changes were performed during this audit.
7. The next P0 gate remains the isolated PostgreSQL 17 restore/replay and backup/Storage reconciliation. The current connected runtime has not established access to the user's Termux dump bytes or a local PostgreSQL 17 restore toolchain; the existing backup must not be requested again or represented as restored.

### Follow-up CI execution-boundary diagnosis — 2026-11-29

The two workflow runs triggered for this exact documentation commit were inspected again through the GitHub Actions run, job, logs and artifact endpoints:

| Workflow | Run | Job | Final state | Job steps | Logs | Artifacts |
|---|---:|---:|---|---|---|---|
| CI | 46223759013 | 141224052206 (`quality`) | completed / failure | `null` | download endpoint returned HTTP 404 BlobNotFound | none |
| Migration replay and security integration | 46223759018 | 141224052209 (`migration-replay`) | completed / failure | `null` | download endpoint returned HTTP 404 BlobNotFound | none |

Both runs were created at `2026-11-29T04:12:19Z` and updated at `2026-11-29T04:12:22Z`; each therefore reached a terminal failure within approximately three seconds. The workflow definitions contain ordinary first steps (checkout, then setup/bootstrap), but the GitHub job API exposes no executed steps. No artifact exists from which to recover the tee diagnostic files.

**Conclusion:** these runs provide no evidence that checkout, dependency installation, TypeScript, lint, tests, build, PostgreSQL service startup, bootstrap, or migration replay began. They also do not prove a source-code defect. The available evidence points to a workflow/job execution boundary before observable step execution, but does not identify the platform-side cause. Do not edit application code or migration SQL to "fix" these failures without a reproducible failing step.

The CI workflow definitions were inspected read-only. No workflow rerun, workflow-dispatch, permission change, repository setting change, or paid runner/service action was initiated. The next diagnostic must obtain a run that exposes job steps/logs (or an explicit GitHub Actions runner/policy error) before any code-level remediation is justified.

## 15.11 P0 live security-policy, private-history and function-boundary audit — 2026-11-29

This section records read-only catalog, ACL, policy and Supabase Security Advisor evidence for the same live project. No personal values, phone numbers, birth dates, or identifiers were selected.

### RLS and policy inventory

- Public `sports_%` base tables: **30**.
- RLS enabled: **30/30**.
- At least one policy present: **30/30**.
- FORCE RLS enabled: **20/30**; the other **10/30** have RLS enabled but not FORCE RLS.
- Therefore the earlier RLS-enabled count must not be interpreted as complete policy or bypass-resistance proof. Non-FORCE tables require explicit owner/service-role path review.
- The three Supabase Advisor `rls_enabled_no_policy` findings are outside the `sports_%` table set: `public.data_bank`, `public.finance_ledger`, and `public.monetization_opportunities`. They are project-wide findings, not Sports OS tables.

### Confirmed P0: specialist history contains private keys while direct authenticated read remains granted

Read-only aggregate query on `public.sports_specialist_profile_history` returned:
- 6 history rows total.
- 2 rows contain JSON keys `phone` and `birth_date` in old/new snapshots.
- No values were selected or exposed during this audit.
- Authenticated has direct `SELECT` and `INSERT` column/table privileges on this relation.
- The current RLS SELECT policy scopes access to active owner/admin membership for the row's tenant; this is tenant-restricted, but it does **not** remove private fields from the two existing snapshots.
- The table does not currently have FORCE RLS.
- Repository-only migration `20261128195000_specialist_private_column_acl_hardening.sql` explicitly revokes all direct privileges on this history table from public, anon, authenticated and service_role until legacy snapshots have been reviewed/redacted and a safe read path exists. That migration is not in the live ledger.

**Decision:** classify this as a P0 privacy boundary gap. Do not expose this history table through client routes or UI. Preserve the two legacy snapshots for evidence; do not delete or rewrite them in place. The planned ACL migration and any historical redaction must be tested in isolated PostgreSQL 17 first, with a documented and approved retention/correction plan.

### Other live private-data ACL observations

- `public.sports_member_private` currently contains plaintext `birth_date` plus encrypted `phone_encrypted` and `national_id_encrypted` columns. Authenticated has SELECT privilege on these columns, gated by the current tenant owner/admin RLS policy. The table is still in the exposed `public` schema; the newer encrypted-envelope/private-schema chain is not in the live ledger.
- `public.sports_athlete_profiles` still contains legacy `phone`, `birth_date`, and `membership_number` columns. Authenticated cannot SELECT/INSERT/UPDATE the `phone` or `birth_date` columns in the current ACL read-back, but can SELECT/INSERT/UPDATE `membership_number`. service_role has SELECT on these private/legacy columns.
- `public.sports_members`, `public.sports_member_history`, `public.sports_member_private`, `public.sports_athlete_profiles`, and `public.sports_specialist_profile_history` currently show broad explicit service_role table privileges in the live ACL read-back. This is a divergence from the repository-only least-privilege proposal `20261128150000_member_private_service_role_minimal_acl.sql`; service_role is a privileged server role and must remain server-only, but the proposed narrow direct-access contract is not yet live.
- `public.sports_member_history` currently has zero rows in the live database; no private-key snapshots were found there in the aggregate check.

### SECURITY DEFINER Advisor findings and source inspection

Supabase Security Advisor reports:
- 10 public-schema SECURITY DEFINER functions executable by `anon`.
- 11 executable by `authenticated`.
- One additional Auth warning: leaked-password protection is disabled.
- The ten anon-callable functions comprise seven public read endpoints (announcements, directory, facility availability, feed, honors, catalogue, facilities) and three public inquiry intake endpoints (facility inquiry, sports inquiry, catalogue-backed sports inquiry). Source inspection shows explicit tenant/publication filters, a fixed `pg_catalog, public` search path, and input/consent checks on intake functions. These grants appear intentional by function purpose, but remain subject to negative integration tests and API exposure review.
- `set_sports_facility_weekly_hours(uuid,jsonb)` is the additional authenticated-callable SECURITY DEFINER function. It is not anon-callable, uses an explicit active tenant membership check with owner/admin/staff roles, validates seven unique weekday entries and writes only within the authorized facility tenant.
- `get_public_sports_facility_availability` does not currently reject null, reversed, or excessively broad requested time windows at the function boundary. Add bounded-input negative tests and review before changing the function; it is a P1 abuse/performance-hardening item, not a proven data leak from this read.
- The Advisor's generic SECURITY DEFINER warnings are not, by themselves, proof of an exploit. Preserve intentional public endpoints while testing tenant scoping, unpublished-row denial, private-column exclusion, malformed input, and rate limiting.
- Leaked-password protection is an Auth configuration finding. No Auth setting was changed; any change requires separate owner approval and compatibility review.

### P0 remediation order (no live writes)

1. Treat specialist history direct read as blocked for product exposure. Prepare the already-authored `20261128195000` ACL boundary for isolated replay; do not apply it live ahead of source/ledger and backup reconciliation.
2. Inspect the actual server routes and browser data paths for direct reads of `sports_specialist_profile_history`, `sports_member_private`, or private athlete columns. Any existing route must be considered a blocker until it is proven not to expose those fields.
3. Replay the encrypted private-data chain and least-privilege service-role migration in order on a disposable PostgreSQL 17 database; verify ACLs, triggers, tenant isolation, rollback and data preservation.
4. Keep service-role credentials server-only and audit route usage before narrowing its privileges.
5. Review the three non-Sports Advisor RLS/no-policy findings separately; do not broaden this Sports OS change into unrelated table policy writes.
6. Add negative tests for SECURITY DEFINER RPCs and bounded facility-availability parameters.
7. Auth leaked-password protection remains a separately approved dashboard configuration task.

No live DDL, DML, ACL, policy, Auth, Storage, migration or application change was performed for this audit.

### Application-route and encrypted-RPC parity check

Read-only inspection of the current branch's member/specialist routes found:
- `app/api/sports/members/[memberId]/private/route.ts` calls `get_sports_member_private_envelope` and `upsert_sports_member_private_envelope`; it requires owner/admin membership, uses `Cache-Control: private, no-store`, validates member UUID and payload, and performs Node.js AES-256-GCM encryption/decryption.
- `app/api/sports/specialists/route.ts` and `app/api/sports/specialists/[memberId]/route.ts` call `create_sports_specialist_encrypted` and `update_sports_specialist_encrypted`; they validate role, payload shape, and specialist type before submitting encrypted envelopes.
- `app/api/sports/members/route.ts` explicitly rejects plaintext `phone` and `birth_date` in the general member-creation payload. It reads/writes `membership_number` in the general member directory for roles with `members:read/create`; keep that field's role exposure under the privacy/capability review.
- The four route RPC names above were checked against the live `public.pg_proc` catalog: **none of the four functions currently exists in the live database**. Their defining migrations are among the eleven repository-only candidates. Consequently, the encrypted member-private and specialist create/update routes are not proven runtime-operational against the current live database; expected behavior is an RPC-not-found failure until the ordered migration chain is safely reconciled and applied through a separately approved release.
- No direct application route reading `sports_specialist_profile_history` was found in the four inspected member/specialist route files. This limited inspection is not a repository-wide proof that no consumer exists; complete code-search and route-consumer inventory remains required.

This route inspection does not reduce the confirmed historical-snapshot privacy gap: the direct table grants and two legacy snapshots remain present in live catalog evidence.

