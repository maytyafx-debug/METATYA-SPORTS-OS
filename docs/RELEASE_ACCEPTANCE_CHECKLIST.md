# METATYA SPORT OS — Release Acceptance Checklist

This checklist is the release gate for the single Ilam provincial Sports OS application and its two connected portals. A successful branch build or isolated database replay is not a production release.

## Current verified branch state

- Branch: `feat/public-website-entry-v1` (PR #23, based on athlete-services integration PR #17)
- Verified head: `e5b4f39f5dd6bd8e8d9e1566d547872c85784ca1`
- CI: PASS — [run 45476096275](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45476096275)
- Isolated migration replay, tenant hierarchy, FK index assertions, and security integration: PASS — [run 45476096126](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45476096126)
- Scope: one Next.js application, one shared database model, one internal management portal, one public portal.
- Live Supabase, Netlify environment, merge, and production deployment: NOT CHANGED.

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
