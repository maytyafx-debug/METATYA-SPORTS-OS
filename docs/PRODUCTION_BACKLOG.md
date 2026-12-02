# Production Backlog — METATYA Sports OS

این موارد عمداً در فاز MVP / تست تغییر داده نمی‌شوند و باید پیش از Production بررسی و تعیین تکلیف شوند.

## Deferred: Supabase legacy project

- [ ] بررسی هشدارهای Security Advisor مربوط به جدول‌ها و سیاست‌های قدیمی خارج از پیشوند `sports_`؛ در فاز MVP دست‌نخورده بمانند.
- [ ] بررسی تنظیمات Auth مربوط به محافظت در برابر رمزهای افشاشده و تصمیم‌گیری درباره فعال‌سازی آن پیش از Production.
- [ ] اجرای ممیزی جامع Security / Performance Advisor پس از تکمیل هسته ورزشی و پیش از انتشار Production.

## Production readiness — Sports OS

- [ ] تکمیل نقش‌ها و مجوزهای CRUD بر اساس ماتریس دسترسی نهایی.
- [ ] افزودن audit log و تاریخچه تغییرات برای عملیات حساس.
- [ ] بازبینی سیاست‌های RLS برای همه جداول جدید `sports_*` پس از هر Migration.
- [ ] آزمون جداسازی Tenant با حداقل دو کاربر و دو سازمان مستقل.
- [ ] طراحی و آزمون پشتیبان‌گیری و بازیابی انتخابی.
- [ ] افزودن تست‌های یکپارچه API و آزمون‌های منفی دسترسی.
- [ ] تثبیت lockfile و اجرای ممیزی وابستگی‌ها در CI.
- [ ] اجرای آزمون build و استقرار آزمایشی پیش از Production.

## MVP scope guard

در فاز MVP فقط جداول و قابلیت‌های متعلق به `sports_*` موضوع تغییر و ممیزی فعال هستند. هیچ جدول Legacy یا تنظیم Auth خارج از محدوده، بدون درخواست و تأیید جداگانه تغییر داده نمی‌شود.


## Netlify staging — 2026-11-17

- [x] شناسایی مخزن واقعی متصل به Netlify: `maytyafx-debug/METATYA-SPORTS-OS`، شاخه `main`.
- [x] آماده‌سازی `netlify.toml` برای Next.js Runtime و Node.js 22.
- [x] اصلاح فیلتر `webpack.watchOptions.ignored` برای حذف ورودی‌های خالی و RegExp ناسازگار با schema Webpack.
- [ ] افزودن کلید عمومی `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` در Netlify با Scopeهای Builds و Functions و بدون علامت Secret.
- [ ] حذف متغیر قدیمی `NEXT_PUBLIC_SUPABASE_ANON_KEY` پس از تأیید متغیر جدید.
- [x] Netlify production-context build برای commit `3e101462f78a8fa1d3868afb926eff19b890ec02` با وضعیت `ready` منتشر شد؛ Deploy ID: `6afc53b1567e5a2f7dfb5682`. سایت همچنان Team SSO-protected است و این انتشار به معنی تأیید Production عمومی نیست.
- [x] GitHub Actions run `44091103349` برای همین commit موفق شد: TypeScript، ESLint، `npm audit --omit=dev` و Next.js production build.
- [ ] افزودن `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` در Netlify با Scopeهای Builds و Functions و بدون علامت Secret؛ مقدار از Supabase Dashboard دریافت شود.
- [ ] حذف `NEXT_PUBLIC_SUPABASE_ANON_KEY` قدیمی که قبلاً به‌عنوان Secret ذخیره شده بود، پس از تأیید کلید Publishable جدید.
- [ ] اجرای smoke test ورود، نشست، داشبورد و APIها پس از ثبت کلید Publishable.
- [ ] آزمون دو کاربر و دو tenant همچنان پیش‌نیاز rollout گسترده‌تر است؛ در بک‌لاگ امنیتی باقی می‌ماند.

این فاز فقط Deploy محدود/آزمایشی را مجاز می‌کند؛ Production عمومی و داده واقعی همچنان مسدود هستند.


## Phase 0 — verified baseline audit (2026-11-19)

- [x] Repository, route, and current PR inventory recorded in `SPORTS_OS_PHASE_0_BASELINE_AUDIT.md`.
- [x] Connected Supabase migration ledger and current sports schema inspected read-only.
- [x] API/RLS role mismatches documented.
- [x] Sensitive `sports_members.phone` and `birth_date` fields identified; a separate private-data table and column-level access proposal added to the pending security migration.
- [x] Member-history hardening and missing foreign-key indexes separated into a follow-on migration.
- [x] Supabase Security and Performance Advisor findings captured.
- [ ] Recover missing historical migration SQL sources and reconcile the local migration chain with the live ledger.
- [ ] Verify the proposed timestamped security migration in an isolated Supabase-compatible database.
- [ ] Add two-tenant/two-user positive and negative RLS integration tests.
- [ ] Validate private-field data-copy counts, grants, access policies, and rollback in isolation.
- [ ] Perform an isolated backup/restore drill.
- [ ] Decide whether the current shared Supabase project is transitional or whether Sports OS requires a separate project/database boundary before public production.

## Confirmed scope boundaries

- No live Supabase schema, policies, rows, Auth settings, or secrets were changed during Phase 0.
- No existing PR was merged.
- The live project is non-empty; treat all existing sports data as production-sensitive.
- Legacy non-sports tables and global Auth settings remain outside this phase and must not be modified as part of Sports OS hardening.
- The new migration is proposed only; do not apply it until the migration-source recovery and isolated test gates pass.


## Unified Ilam Sports OS — implementation track (2026-11-23)

**Accepted product boundary:** exactly one Sports OS application for the Ilam provincial sports organization, with one internal management portal and one public portal. Sport-specific capabilities are modules inside this application; they are not separate products, deployments, repositories, or default tenant boundaries. See [ADR-001](architecture/ADR-001_SINGLE_UNIFIED_ILAM_SPORTS_SYSTEM.md).

### Verified implementation steps

- [x] Record the single-product architecture decision in ADR-001.
- [x] Align the root README, shared-platform requirements, domain requirements, Ilam reference notes, and platform presentation with the single-product boundary.
- [x] Expose football and volleyball module routes from the central management portal.
- [x] Remove the football module's hard-coded `ilam-football` tenant slug and require an authorized active organization selection when the user has multiple active memberships.
- [x] Keep sport module routes and APIs inside the same Next.js application and release lifecycle.
- [x] CI and isolated migration replay passed for commit `2b4e631523032eea029a805933b3f7ab07b4e8d4`.
- [x] Volleyball active-membership filtering and tenant-scoped state reset verified by CI and isolated migration replay for commit `68b58e1c5b313d185c8010f09312ee48f80acf82` and final branch head `f8697afe33d86d6c7dbd4c477327a6848023a951`.

### API and domain audit — first pass (2026-11-23)

- [x] Enumerate application routes, API route files, migrations, and shared tenancy helpers from the branch tree.
- [x] Confirm internal API route patterns use authenticated tenant resolution and tenant-scoped record queries in the inspected endpoints.
- [x] Confirm the public feed is configured for one active public organization by environment slug; it does not use sport type as a tenant boundary.
- [x] Confirm public events/results require explicit publication flags; public announcements expose summaries; public honors enforce recipient consent and guardian confirmation for minors.
- [x] Confirm inspected member-directory APIs omit phone and birth-date fields.
- [ ] Complete exhaustive review of every nested API route, mutation, RLS policy, and module page.
- [ ] Reconcile role capability implementation with the documented role matrix and database policies.
- [ ] Define canonical sport/discipline catalogue; current member, event, inquiry, directory, and honors contracts still accept free-text `sport_type`.
- [ ] Design a non-destructive mapping and migration plan for existing free-text values; no live data values were queried or changed.
- [ ] Review public portal field allowlists, publication lifecycle, and age/consent safeguards end-to-end.
- [ ] Add cross-module integration tests proving shared identity/organization authorization and separation of private/public data.

### Remaining unified-product work

- [ ] Consolidate shared member, event, competition, result, publication, audit, and reporting contracts without breaking sport-specific domain rules.
- [ ] Complete navigation and role-aware access across the single internal portal and public portal.
- [ ] Reconcile the full migration history and verify all proposed schema changes in isolated PostgreSQL/Supabase-compatible environments.
- [ ] Complete backup/restore drill and production readiness review.
- [ ] Review repository branch governance; the current feature branch is not protected in GitHub.
- [ ] Obtain separate explicit authorization before any live Supabase migration, Netlify change, or deployment.

**Release gate:** no production release is authorized by this backlog entry. A successful CI run proves only the tested commit and isolated test environment; it does not authorize live database changes or publication of real athlete data.


## Canonical sports catalogue — implementation (2026-11-23)

- [x] Add shared, non-tenant-owned `sports_catalogue` with stable UUID/code, Persian and English labels, sport/discipline kind, parent reference, active/retired status, and ordering.
- [x] Seed only the already implemented Football and Volleyball modules; this is a minimal baseline, not an exhaustive provincial sport inventory.
- [x] Add `sports_catalogue_aliases` for conservative legacy label matching (Persian and English variants).
- [x] Enable and force RLS on both catalogue tables; authenticated reads require an active membership in an active organization. No anonymous read or tenant-scoped catalogue writes are granted.
- [x] Add authenticated `GET /api/sports/catalogue` using the shared tenant resolver and private no-store caching.
- [x] Document stable identifiers, API contract, security, and non-destructive migration rules in `SPORTS_CATALOGUE_CONTRACT.md`.
- [x] Preserve every existing free-text `sport_type` column and record; no automatic backfill or data rewrite is included.
- [ ] Wire catalogue codes into member, event, inquiry, directory, honors, and sport-module forms/API contracts with compatibility validation.
- [ ] Inventory existing distinct legacy labels in an approved isolated environment and produce an ambiguity/unmatched review report before mapping.
- [x] Add nullable canonical UUID references and restrictive foreign keys for members, events, public inquiries, public directory entries, and honors; preserve all legacy `sport_type` values without backfill. Migration: `20261124001000_sports_catalogue_nullable_references.sql`.
- [ ] Wire optional `sport_catalogue_id` validation and canonical labels into member, event, inquiry, directory, honors, and sport-module forms/API contracts; keep legacy text compatibility until approved mapping and rollback gates pass.
- [ ] Inventory existing distinct legacy labels in an approved isolated environment and produce an ambiguity/unmatched review report before mapping.
- [ ] Expand the initial catalogue only from an approved provincial sport/discipline list.

**Evidence:** Catalogue foundation/API commit `9bfb793f1ec86343ef4b97e2ad0a1432aacf4c4f` passed CI run `45230587449` (TypeScript, ESLint, tenant/scoring tests, dependency audit, Production build) and isolated Migration Replay run `45230587187`. Verification record: `docs/VERIFICATION_2026-11-23.md`. Nullable-reference migration `20261124001000_sports_catalogue_nullable_references.sql` was added afterward and requires its own CI and isolated Migration Replay before verification.

**Safety boundary:** no live Supabase query, schema change, seed, Netlify setting, deployment, or public release was performed or authorized.


## New approved product capabilities — reservations, reporting, federation directory (2026-11-23)

**Scope decision:** add all three capabilities to the existing single METATYA-SPORTS-OS application. They share its internal management portal, public portal, identity, organization scoping, audit and canonical sports catalogue. They are not independent systems or sport-specific tenants. Product contract: [RESERVATIONS_REPORTING_FEDERATION_LINKS.md](RESERVATIONS_REPORTING_FEDERATION_LINKS.md).

### Facility reservations
- [ ] Design shared facility/venue register with organization scope, capacity, amenities, operating hours and publication state.
- [ ] Design availability calendar including operating hours, confirmed reservations, maintenance and blocked periods.
- [ ] Implement reservation request and review lifecycle: submitted, under review, approved, rejected, cancelled, completed, no-show.
- [ ] Enforce server/database-backed overlap prevention and concurrent approval tests; do not rely on client-side availability checks.
- [ ] Add role-gated approve/reject/reschedule/cancel actions and auditable reason/history.
- [ ] Add public published-facility view and request submission; a submitted request is not a confirmed booking.
- [ ] Define applicant-data retention and privacy rules before production.
- [ ] Keep payments out of scope until a separate payment specification and provider approval.

### Reporting and analytics
- [ ] Define authorized report catalogue for memberships, athletes/coaches/referees, events/results, facility utilization/reservations and operational workload.
- [ ] Implement organization-safe filters, date ranges, sport/discipline and status filters.
- [ ] Add report metadata (period, filters, generation time and organization scope) and reproducible aggregates.
- [ ] Add CSV export with explicit permission checks and audit logging; assess PDF/XLSX separately.
- [ ] Test cross-tenant isolation, private-field exclusion, minor privacy, date boundaries and export authorization.

### Global and federation website directory
- [ ] Add an internal directory of international/continental/national federations and authoritative sports resources.
- [ ] Keep all official website URL fields empty/null until each authoritative link is reviewed and approved; do not invent placeholder URLs.
- [ ] Render entries without URLs as non-clickable text indicating that the link is not registered yet.
- [ ] Add link verification status, last-verified date and change audit.
- [ ] Keep external synchronization, scraping and API integrations out of scope until separately approved.

**Delivery gates:** additive schema only; isolated migration replay; role/tenant/privacy/audit tests; CI and production build. No live Supabase SQL, Netlify configuration, or deployment is authorized by this scope addition.


### Integrated implementation follow-up — 2026-11-23
- [x] Audit existing facility inventory, booking request/review API, internal reservation page, reporting API/page, and prior additive schema migration before extending.
- [x] Add shared internal federation directory with nullable official HTTPS URL, verification state and owner/admin-only management; no guessed URLs or placeholder links.
- [x] Add append-only audit history for facility booking creation, status decisions and schedule changes.
- [x] Validate calendar dates and apply report date filters to dated member/result/event/booking records.
- [x] Add direct dashboard navigation to facility reservations, reports and federation directory.
- [ ] Complete isolated Migration Replay and CI for the follow-up federation/audit migration.
- [ ] Add end-to-end tenant/API tests for booking creation, manager decisions, overlap prevention and audit visibility.
- [ ] Add public facility publication and anonymous reservation-intake design with privacy, consent, rate limiting and approval workflow.
- [ ] Add opening hours, maintenance blocks, availability calendar and configurable booking durations.
- [ ] Expand report dimensions and verify export metadata and authorization.
- [ ] Add public read-only federation directory only after publication policy and official URLs are approved.

**Operational boundary:** authenticated member reservation requests and management reports exist in this branch; public/anonymous reservations are not yet implemented. Federation directory URLs remain NULL until a real official HTTPS source is entered and verified.


## Athlete Portal — implementation without database changes (2026-11-23)

- [x] Preserve `/portal` as the existing public sports website; it is already occupied and must not be overwritten.
- [x] Add athlete route alias `/portal/athlete`, backed by the existing authenticated self-service page at `/portal/account`.
- [x] Extend the self-service API to return only the athlete profile linked through `sports_member_accounts` for the authenticated user and selected active tenant.
- [x] Return competition name, score, rank and date by querying results with the server-derived linked `member_id`; the client cannot choose or override the member ID.
- [x] Add a login return path limited to athlete portal routes and expose the athlete portal link from the public site.
- [ ] A dedicated `athlete` value is NOT available in the current database role constraint. Existing role `member` is used as the athlete role alias; adding a new role requires an approved schema change.
- [ ] Manager-side creation of Auth credentials is not implemented in this no-database-change scope. Existing manager account-linking expects a pre-provisioned Auth user with an active `member` membership. Do not create passwords or Auth users from a client-side flow.
- [ ] Current `sports_results` RLS is tenant-member scoped, not athlete-row scoped. The API narrows results using the authenticated user's account mapping and server-derived member ID, but strict per-athlete RLS on `sports_results` requires a separately approved database policy change.
- [ ] Verify TypeScript, ESLint, unit tests and production build in CI. No Supabase SQL, migration, Auth setting, or live deployment is part of this work.


## Integrated athlete access and self-service hardening — 2026-11-23
- Manager provisioning flow creates an Auth user, an active `member` tenant membership, and the athlete-to-account link through a server-only Supabase Admin client. The service-role secret is read only on the server and is never returned to the browser.
- Provisioning is owner/admin-only, validates the athlete record against the selected tenant, requires an explicit manager attestation that the email is verified/authorized, uses a minimum-length initial password, and compensates by deleting the new Auth user if membership/link creation fails.
- Athlete profile and result SELECT policies now permit a `member` account to read only the record and results mapped to its own Auth UID. Other operational roles retain the previous tenant-scoped read permissions.
- Migration replay adds a synthetic two-athlete same-tenant assertion proving that the linked member cannot read another athlete's profile or result.
- Provisioning requires the server environment variable `SUPABASE_SERVICE_ROLE_KEY`; if it is absent, the API fails closed and does not attempt account creation.
- These migrations remain branch artifacts only; no live database was changed.


## Facility operating-hours and maintenance calendar — implementation track (2026-11-23)

- [x] Add Asia/Tehran IANA timezone default for facilities; validate timezone values.
- [x] Add organization-scoped weekly hours with exactly seven weekday entries and closed-day support.
- [x] Add maintenance, closure, and internal-event blocks with manager-only access and append-only audit.
- [x] Enforce opening hours and active blocks at database booking approval time.
- [x] Serialize block creation and booking approval using the same facility lock to prevent race-condition overlap.
- [x] Include active blocks in the public busy-interval feed without exposing private reasons or internal metadata.
- [x] Add internal UI and API for weekly hours, maintenance blocks, cancellation, and calendar review.
- [ ] Complete CI and isolated migration replay for the new migration.
- [ ] Add browser/API end-to-end tests for manager permissions, public visibility, timezone boundaries, and concurrent booking/block actions.
- [ ] Define and approve applicant inquiry retention, deletion, and contact/notification procedures before public production.
- [ ] Configure the public tenant slug and required public Supabase environment values only after separate approval and operational review.

**Operational note:** facilities with no saved weekly-hours rows retain legacy behavior and do not yet enforce opening hours. The management page explicitly warns about this. New public busy intervals include active blocks, but a real availability calendar still requires configured hours and operational acceptance testing.


## Facility calendar security hardening — verified (2026-11-23)

- [x] Public availability now requires an active tenant, an active published facility, and `public_booking_enabled=true`.
- [x] Direct availability requests by known facility UUID do not disclose intervals for suspended tenants.
- [x] Public facility discovery and availability use `Cache-Control: no-store`, so unpublishing is not delayed by shared cache.
- [x] Migration replay asserts suspended-tenant and disabled-public-booking behavior.
- [x] Latest CI run `45257745921` and Migration Replay run `45257745917` passed for commit `029fb02423b2c1be089ce51b49b8983c4a4af913`.

**Release gate:** see [RELEASE_ACCEPTANCE_CHECKLIST.md](RELEASE_ACCEPTANCE_CHECKLIST.md). Live Supabase and Netlify changes remain unauthorized and were not performed.


## Canonical sport catalogue — core form/API wiring (2026-11-23)

- [x] Shared authenticated picker endpoint for active catalogue entries.
- [x] Narrow public catalogue RPC and endpoint; anonymous access does not grant direct table reads.
- [x] Member and event APIs persist optional canonical sport references with server-side active-entry and label validation.
- [x] Public inquiry intake uses a backward-compatible RPC overload to persist canonical sport references.
- [x] Directory and honors APIs/forms accept optional canonical sport references.
- [x] Dashboard, public registration, directory, and honors forms retain free-text fallback for sports not yet seeded.
- [ ] Expand the approved catalogue beyond the minimal Football/Volleyball seed after provincial review.
- [ ] Add discipline hierarchy selection and map sport-specific module forms to canonical IDs.
- [ ] Add browser/API end-to-end tests for canonical selection, retired IDs, and free-text fallback.

Existing records and free-text values are not backfilled or rewritten.
