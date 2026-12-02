# Ilam Sports OS — Integrated Operational Readiness Control

**Document status:** working execution control  
**Canonical repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Integration branch:** `integration/ilam-operational-readiness-v1`  
**Reference date:** 2026-11-24  
**Supabase project:** `megbqtoihsuouiaxpifl`

## 1. Single-product decision

METATYA SPORTS OS is one application, one shared data/auth/security core, one release line, and two connected portals:
- Internal management portal for authorized provincial, county, club, and discipline operators.
- Public portal for athletes, families, clubs, and the public.

Sport disciplines are modules inside this product. They must not become separate tenants, databases, deployments, or duplicate identity/permission systems.

## 2. Confirmed provincial root organization

The live Supabase project contains the active root organization:
- Name: `هیئت ورزشی استان ایلام`
- Slug: `ilam-sports-board`
- Tenant ID: `18dbd7e2-bdb1-4a82-b742-b1c6b2e0128c`
- Status: `active`

The existing `public.sports_tenants` schema has no parent/child column or hierarchy relation. The root tenant exists, but county/club/organizational delegation is **not yet implemented**. The hierarchy must be added as an additive, backward-compatible design and validated against current tenant resolution, membership, RLS, and API behavior before any live migration.

## 3. One integrated execution register

Work is tracked once against the following release gates. Existing PRs, migrations, tests, and documents are evidence inputs; they are not restarted or re-created.

| Gate | Unified work package | Exit evidence |
|---|---|---|
| A | Branch and PR consolidation | One conflict-free release candidate; duplicate changes identified; dependency order documented |
| B | Organization hierarchy and governance | Root/province/county/club model; delegated scope; role inheritance rules; cross-tenant negative tests |
| C | Database and security reconciliation | All migration sources classified; missing historical SQL recovered or explicitly retired through reviewed forward reconciliation; RLS/grants/storage/auth contract verified |
| D | Internal management portal | Role-based workflows for people, organizations, disciplines, events, finance, facilities, correspondence, approvals, and reporting |
| E | Public portal and athlete self-service | Approved public content, athlete account, digital card, profile/history, results, renewal, correction requests, honors/certificates, insurance and fees |
| F | Shared sports services | Athlete/coach/referee/club/facility registries; competition calendar and results; talent development; honors; notifications; files; audit; API integrations |
| G | Discipline modules | Reusable discipline contract and acceptance tests; each sport reuses the shared core and portals |
| H | Quality and operational acceptance | CI, isolated migration replay, security/privacy tests, browser E2E, mobile/RTL/accessibility, backup/restore drill, monitoring and health checks |
| I | Controlled release | Approved staging candidate, acceptance sign-off, production deployment, post-deploy checks, and final operator documentation |

## 4. Existing work to reuse — do not duplicate

- PR #23 contains the public portal entry and Hall of Fame implementation on top of the athlete-services base. PR #22 was superseded and must not be reintroduced.
- PR #17 → #18 → #20 is the athlete-services, athlete-portal, and integration-gates dependency line; verify the latest exact heads before calling it release-ready.
- PR #13 and #14 contain Platform Owner and role/RLS foundations; reconcile them with the live authorization contract before integration.
- PR #16 contains the Ilam dashboard foundation and should be reused, not rebuilt.
- PR #11 contains the volleyball federation operations work but has unresolved branch divergence/conflict and must not be force-merged.
- PR #15 is the sport-agnostic Talent Marketplace draft. Keep its public discovery and sponsorship boundary distinct from private Sports OS administration; integrate only after shared identity, consent, privacy, and age-safeguard contracts pass review.
- PR #19 and the existing master inventory/security execution documents are the reference registers. Update evidence in place rather than creating repeated audits.

## 5. Database reconciliation — blocking rules

The existing master inventory records 36 repository migration files, 21 live ledger versions, 20 repository-only versions, and five live ledger versions whose original source files are missing. These counts are the current documented baseline, not permission to bulk-apply SQL.

Required treatment:
1. Recover the exact five historical migration sources from verifiable commits, artifacts, or backups. Never fabricate an old migration under its original version.
2. Classify each repository-only migration against the live schema, policies, grants, triggers, data, and dependencies.
3. Replay the selected sequence in an isolated PostgreSQL-compatible environment.
4. Produce a reviewed forward-reconciliation plan for any missing or divergent behavior.
5. Apply only specifically approved live changes, one controlled batch at a time, followed by read-back verification.

Previously observed ACL/RLS findings and Data API checks remain release blockers until their intended contracts are verified. Do not silence advisors by granting broad access or changing policies without a route-by-route authorization model.

## 6. Runtime and release blockers already known

- The staging site's last documented preview is based on PR #16 and does not contain the complete later athlete/public/security candidate.
- Public feed and Hall of Fame database objects were absent in the prior live read-only check; PR #23's SQL remains proposal-only until explicitly approved and reconciled.
- Public portal runtime configuration requires the correct provincial tenant identifier/slug. The provincial root tenant now exists; this does not mean Netlify environment variables have been configured.
- Athlete portal still requires synthetic-account browser E2E and role/tenant negative tests.
- Guardian consent and safeguarding, payment-provider sandbox, notifications, private file storage, backup/restore, monitoring, and accessibility need operational evidence before full launch.
- A successful CI/build or a ready preview is not proof of a complete live user journey.

## 7. Approval boundaries

This branch and document are preparation work only. The following remain separate approval gates:
- Live Supabase schema/data/migration/grant/policy/Auth/Storage changes.
- Netlify environment-variable changes and staging/production deployments.
- Pull-request merges and production release.

No service-role or other secret may be exposed to browser code. Use synthetic test identities and data for acceptance. Never use real athlete or minor data for test fixtures.

## 8. Definition of operational

The project is operational only when all gates A–I have evidence, the two portals and supported roles pass end-to-end tests, database access and public/private data boundaries are verified, backup restoration is demonstrated, monitoring is active, staging acceptance is signed off, and the approved production deployment passes post-release health checks.

The final installation and operator guide is delivered after operational acceptance, not before.
