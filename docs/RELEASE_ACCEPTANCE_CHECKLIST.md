# METATYA SPORT OS — Release Acceptance Checklist

This checklist is the release gate for the single Ilam provincial Sports OS application and its two connected portals. A successful branch build or isolated database replay is not a production release.

## Current verified integration state (2026-11-26)

- Canonical integration branch: `integration/sports-os-unified-v1`
- Verified integration head: `908aba09b94b4ec5659d26946f54b69b7c807e17` (PR #24; open, draft, unmerged at last read-back).
- Quality CI: PASS — [run 45759347872](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45759347872), including TypeScript, ESLint, security/tenant tests, dependency audit, and production build.
- Isolated migration replay/security assertions: PASS — [run 45759347844](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45759347844); 47 migration files replayed in CI. This is isolated CI evidence, not a local throwaway replay or live-database verification.
- PR #26 UI refresh is a separate open, unmerged change; its PR-specific CI status was not verified at last read-back.
- Scope remains one Next.js application, one shared database model, one internal management portal, and one public portal.
- Live Supabase, Netlify environment, merge, and production deployment: NOT CHANGED by this work.

## Gate 1 — Code and database contract

- [x] TypeScript, ESLint, existing unit tests, production dependency audit, and Next.js production build pass in CI.
- [x] Full historical migration chain replays in isolated PostgreSQL CI.
- [x] Tenant/RLS, member self-service, volleyball integration, public inquiry, facility booking, facility hours, maintenance-block, and audit assertions pass in isolated CI.
- [x] Public facility discovery is restricted to active tenants and explicitly published facilities.
- [x] Public availability is limited to active tenants and facilities with public booking enabled.
- [x] Public facility responses are no-store to prevent stale publication state after unpublishing.
- [x] Public busy intervals include approved bookings and active blocks only; internal reasons and applicant data are not returned.
- [ ] Complete API/browser end-to-end tests for all roles, two tenants, public intake, account provisioning, calendar workflows, and publication revocation.
- [ ] Complete the full role/capability matrix review for every API route and management page.
- [x] Wire canonical sport references into core member, event, public inquiry, directory, and honors forms/APIs with free-text fallback.
- [ ] Expand the approved catalogue beyond the minimal Football/Volleyball seed and wire discipline selection into sport-specific module forms.

## Gate 2 — Live Supabase readiness

Requires separate explicit authorization before any live mutation.

- [x] Capture a fresh read-only snapshot of the live migration ledger, tenant schema, selected grants, and Supabase security/performance advisors.
- [ ] Complete object-by-object reconciliation of all migration files, functions, triggers, policies, grants, and live data before any live migration.
- [ ] Review every migration diff for additive behavior, constraints, indexes, RLS, grants, triggers, and rollback/forward-repair strategy.
- [ ] Take and verify a restorable backup before applying any migration.
- [ ] Apply approved migrations in a controlled maintenance window.
- [ ] Run post-migration RLS checks with at least two users in two separate tenants.
- [ ] Verify member self-service, public inquiry, booking overlap, hours, maintenance, audit, and public publication against the live schema.
- [ ] Confirm data retention, deletion, guardian consent, and applicant contact-handling policy.

## Gate 3 — Netlify configuration and deployment

Requires separate explicit authorization before changing site settings or deploying.

- [ ] Confirm the dedicated staging target is `mtx-sportsos-staging` and verify its linked repository and branch. Do not modify the legacy site `mtx-sportsos-7q4m9v`; identify and approve a separate production site before release.
- [ ] Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the appropriate build/runtime scopes.
- [ ] Configure `SPORTS_PUBLIC_TENANT_SLUG=ilam-sports-board` in the server/runtime scopes used by the public feed and Hall of Fame APIs.
- [ ] Configure `SUPABASE_SERVICE_ROLE_KEY` as a server/Functions-only secret because the current Hall of Fame manager/public APIs and athlete Auth provisioning require it. Never expose it to browser bundles.
- [ ] Confirm no service-role key or secret is exposed through client bundles, logs, source maps, or public build output.
- [ ] Run a deploy preview first, then authenticated and anonymous smoke tests.
- [ ] Confirm the site is not unintentionally exposed or blocked by team SSO/domain protection.
- [ ] Verify `SUPABASE_SERVICE_ROLE_KEY` and all required public Supabase settings by a successful, secret-safe read-back; the current Netlify environment-variable read returned a site/team lookup error.
- [ ] Confirm the final public domain, TLS, redirects, headers, and cache behavior.

## Gate 4 — Organization setup and acceptance testing

- [ ] Confirm the provincial organization record and its approved public slug.
- [ ] Confirm owner/admin/staff membership assignments and least-privilege access.
- [ ] Review the initial sport catalogue with the provincial board; current seed data is only a minimal Football/Volleyball baseline.
- [ ] Configure and verify weekly opening hours for each published facility.
- [ ] Review facility addresses, capacities, public descriptions, publication flags, and booking-enabled flags.
- [ ] Run a complete test cycle: member request, manager review, account provisioning, athlete login, competition/event, result, public publication, facility request, internal decision, and audit history.
- [ ] Verify that minors' personal information is not publicly disclosed and that guardian confirmation is required where applicable.
- [ ] Verify CSV reports against source records and tenant boundaries.

## Gate 5 — Operational readiness

- [ ] Define backup schedule, retention, restore objectives, and responsible operator.
- [ ] Complete a documented restore drill in an isolated environment.
- [ ] Configure error monitoring, uptime checks, alert routing, and incident ownership.
- [ ] Define data retention/deletion for public inquiries and contact details.
- [ ] Approve privacy notice, terms, and public contact process.
- [ ] Configure and test email/SMS/in-app notifications before representing them as active.
- [ ] Keep payments disabled until a separate payment-provider specification, reconciliation, and receipt workflow are approved and tested.
- [ ] Complete final security/performance review and resolve accepted high-severity findings.

## Release decision

Production release is permitted only when all required gates are checked, evidence is linked, and the owner explicitly approves the live database and Netlify operations. No CI result alone grants that permission.


## Live advisor findings recorded on 2026-11-24

- Security advisor reports three tables with RLS enabled and no policies: `data_bank`, `finance_ledger`, and `monetization_opportunities`. A read-only grant check found no `anon` or `authenticated` table grants; access is currently held by `service_role` only. Do not add permissive policies just to silence the informational lint. Review server-side callers and keep this boundary explicit.
- Auth leaked-password protection is disabled and remains a dashboard-level security setting requiring an authorized operator change.
- Performance advisor identified eight uncovered foreign keys. Seven are on tables present in the replayable chain; candidate migration `20261124210000_sports_fk_covering_indexes.sql` adds those seven indexes and isolated replay checks them. The eighth references `sports_specialist_profile_history`, whose exact historical source migration is not present in the release branch; that index is deferred until the source is recovered. This migration has not been applied to the live project.
- Five unused-index notices are informational; indexes are not dropped without query workload evidence.


## Candidate additions in verified head e5b4f39

- [x] Hall of Fame manager creation requires publication consent; minors require guardian confirmation; public API filters out unapproved or unconsented records.
- [x] Tenant hierarchy migration adds parent references, organization type, cycle prevention, and isolated positive/negative tests. Membership is deliberately not inherited from parent to child.
- [x] Seven FK covering indexes are added for tables available in the replayable chain. The eighth advisor finding remains deferred because the exact historical source for `sports_specialist_profile_history` is not in this release chain.
- [x] Current-head CI and isolated migration replay both pass.
- [ ] Live migration application, Auth password protection, Netlify environment configuration, integrated staging deploy, browser E2E, restore drill, and production acceptance remain open.


## RBAC drift found during integration audit (2026-11-26)

- The role table in `docs/TENANT_SECURITY_MODEL.md` is a proposed target contract, not the currently enforced application matrix.
- Current `lib/tenancy/permissions.ts` grants capabilities only to owner, admin, and referee. Coach, staff, and member currently have empty capability sets; the matching permission test explicitly asserts denial for those three roles.
- Current application tests deny hard-delete capabilities for every role, including owner. This conflicts with the role table's owner-delete wording. Hard delete remains denied; do not grant it as a documentation-only fix.
- Do not enable the documented coach/staff/member permissions until each API route, management page, and corresponding RLS policy is reconciled and positive/negative tests prove the same contract.
- Release blocker: role/capability drift is unresolved. No claim of operational RBAC is permitted until this gate is closed with evidence.


### Additional API/RLS mismatches confirmed in core endpoints

Read-only comparison of `app/api/sports/members/route.ts`, `events/route.ts`, `results/route.ts`, and migration `20261119120000_sports_tenant_security_alignment.sql` found:

- The database policies allow coach/staff/member reads for events/results and coach/staff inserts for events/results, while the current application helpers deny all capabilities to those roles. The members RLS policy allows coach/staff reads and staff inserts/updates, but the current members API gates those operations to owner/admin/referee or owner/admin respectively.
- The members API selects `sport_catalogue_id`, `membership_number`, and `category`, and its insert writes those columns. The same migration's authenticated column grants list only `id, tenant_id, full_name, sport_type, status, created_at` for SELECT and only `tenant_id, full_name, sport_type` for INSERT. This is a concrete column-grant/API-contract mismatch that can cause authenticated member reads/writes to fail even when role checks pass.
- These findings are source-level comparisons only. No live SQL was executed and no runtime behavior is claimed. Resolve the column-grant mismatch and role matrix together in a reviewed migration/code change, then test using authenticated users for each role and at least two tenants.


## Netlify/runtime release blockers (read-only audit, 2026-11-26)

- The currently published staging deploy inspected is an older PR #25 deploy built from commit `908aba09b94b4ec5659d26946f54b69b7c807e17`; it does not contain PR #30's portal/dashboard/module changes. Do not use it as verification of PR #30.
- The staging site's environment inventory exposes the public Supabase URL/key and public tenant variables, but no `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` key was present in the returned key inventory. Server routes that depend on `lib/supabase/admin.ts` therefore need an explicit secure runtime-configuration check before being considered operational. No secret value was requested or changed.
- The configured `SPORTS_PUBLIC_TENANT_ID` does not match the approved Ilam tenant ID recorded for this deployment. Treat the public tenant binding as unresolved; do not rewrite the environment value until its intended usage and target are independently confirmed.
- No Netlify environment variable, deploy, live database, or production setting was modified during this audit.
- Release gate: obtain a fresh deploy from the reviewed integration candidate, verify server-only credentials through the secure Netlify UI, reconcile the public tenant binding, and run authenticated smoke tests before operational sign-off.
