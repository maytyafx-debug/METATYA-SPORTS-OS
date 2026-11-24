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
