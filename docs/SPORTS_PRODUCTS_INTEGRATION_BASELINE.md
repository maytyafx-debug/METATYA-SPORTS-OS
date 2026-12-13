# METATYA SPORTS OS — Sports Products Integration Baseline

**Status:** Initial repository-level audit; implementation and runtime integration are not yet verified.  
**Audit date:** 2026-11-26  
**Tracking issue:** [#27 — Unified sports-products integration](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/issues/27)

## 1. Purpose and non-goals

This document establishes one evidence-based baseline for connecting METATYA sports products through METATYA SPORTS OS without rebuilding shared capabilities.

It does not authorize repository consolidation, production deployment, live database changes, data migration, or public release. Existing product repositories and deployment boundaries remain independent.

## 2. Confirmed repository inventory

| Repository / area | Evidence found | Current classification |
|---|---|---|
| `maytyafx-debug/METATYA-SPORTS-OS` | Next.js application, Supabase SSR, tenant resolution, membership/event/result APIs, volleyball module, migrations and tests | Sports domain core; existing implementation foundation |
| `maytyafx-debug/ilam-shooting` | Static Persian public portal, news/calendar/achievement/committee pages, registration forms, Cloudflare Pages Function | Independent public portal; no Sports OS runtime client/API integration found in inspected source |
| Sports OS Ilam reference documents | `ILAM_SPORTS_SOURCE_REGISTER.md`, `ILAM_SPORTS_SYSTEMS_REFERENCE.md` | Requirements/reference material already imported; not implementation |
| Sports OS parent architecture | `METATYA_PARENT_CHILD_ARCHITECTURE.md` | Existing hierarchy decision; reference copy |
| Sports OS manual onboarding | `scripts/manual/bootstrap_ilam_football_tenant.sql` | One manual tenant bootstrap script for **Ilam Football**; not proof of integration with the separate `ilam-shooting` portal |

## 3. Existing Sports OS capabilities observed

- Authenticated tenant resolution through Supabase Auth and active membership checks.
- Active tenant status is checked in the current resolver.
- Initial tenant-scoped GET/POST APIs exist for members, events, and results.
- Volleyball-specific API routes and scoring code exist.
- Shared-platform and tenant-security architecture documents exist.
- A historical migration reconciliation/security backlog remains relevant.

These observations are repository-level only. They do not establish production readiness or a live, verified integration.

## 4. Existing Ilam public portal capabilities observed

- Public HTML pages for home, news, calendar, achievements and committees.
- Separate HTML registration forms.
- Form submissions are handled by a Cloudflare Pages Function at `/api/submit`.
- The inspected function sends form submissions to a Telegram destination using Cloudflare environment secrets.
- No Sports OS API client, authenticated tenant context, Sports OS API URL configuration, or verified data synchronization was found in the inspected portal source.

The current portal submission path must not be silently replaced. It is a working product boundary that must be preserved while a separately tested adapter is introduced.

## 5. Critical identity clarification

The repository contains a manual SQL script for an `ilam-football` tenant. The separate `ilam-shooting` repository is a public portal for another sports organization.

They must not be treated as the same tenant or the same integration target. Before connecting either, the organization identity, authorized administrator, tenant ID, and system-of-record ownership must be verified. No tenant or membership should be created or changed by assumption.

## 6. Capability ownership — initial classification

| Capability | Single intended owner | Product behavior |
|---|---|---|
| Sports tenant and organization membership | METATYA SPORTS OS | Products consume authorized tenant-scoped services |
| Common member directory and role-controlled records | METATYA SPORTS OS | Product-specific views may adapt the shared records |
| Common events and results infrastructure | METATYA SPORTS OS | Sport-specific rules remain in sport modules |
| Public news, announcements and editorial pages | Relevant product / organization portal | Remain product-owned unless a verified shared content service is later justified |
| Public presentation and navigation | Relevant product portal | Preserve existing experience and deployment |
| Form intake and external notification adapter | Product integration boundary, backed by approved shared contracts where justified | Keep credentials in platform secret storage; do not duplicate secrets or expose them to browsers |
| Sport-specific business rules | Relevant Sports OS module | Do not move into the generic core |
| Cross-product security, consent, API versioning and governance | METATYA parent standards | Each core implements its applicable controls |

This is a preliminary ownership map. Any ambiguous capability remains unassigned until evidence and owner approval resolve it.

## 7. Verified gaps

1. No runtime connection from the inspected `ilam-shooting` portal to Sports OS APIs was found.
2. The portal currently sends submissions to Telegram; there is no verified authenticated record-creation flow in Sports OS.
3. The Sports OS API foundation is limited to initial member/event/result workflows; complete CRUD and full shared operations are not established.
4. The existing manual `ilam-football` bootstrap does not establish the identity or readiness of the `ilam-shooting` tenant.
5. Supabase migration-source reconciliation and database-boundary decisions remain gates before live schema work.
6. No end-to-end contract test or runtime evidence currently proves a product-to-Sports-OS integration.

## 8. Safe implementation sequence

### Gate A — identity and data ownership
- Identify the exact Ilam organization/product intended for the first pilot.
- Verify the authorized organization administrator and existing tenant, if any.
- Decide which system is authoritative for each data class.
- Confirm that no existing records or forms will be overwritten or discarded.

### Gate B — versioned integration contract
- Define the smallest required API surface based on the actual portal workflows.
- Require server-side authentication/authorization, tenant scope, input validation, audit, rate limiting and idempotency where applicable.
- Define error handling, retries, correlation IDs and data provenance.
- Do not expose service-role credentials or privileged keys in browser code.

### Gate C — isolated pilot
- Add an adapter without removing the existing portal submission path.
- Start with a non-sensitive, synthetic-data read-only or sandbox flow.
- Add positive and negative authorization, tenant-isolation, validation and regression tests.
- Enable writes only after the contract and security tests pass.

### Gate D — repeatable onboarding
- Extract only proven reusable adapter/configuration patterns.
- Document how another federation, club or academy connects without copying the core.
- Keep repositories, data boundaries, deployments and release processes independent.

## 9. Explicit prohibitions

- No repository merge or monorepo conversion as a shortcut.
- No assumption that two Ilam references identify the same organization.
- No live Supabase migration, tenant creation, data transfer or destructive update without a separate verified plan and approval.
- No public exposure of private member information.
- No replacement of existing portal workflows before an equivalent tested path exists.
- No status claims beyond code, tests and runtime evidence.

## 10. Acceptance criteria

The integration is complete only when:
- The pilot organization and tenant identity are verified.
- The capability ownership matrix is approved and no duplicate shared implementation remains.
- The versioned contract and adapter are implemented.
- Automated contract and tenant-isolation tests pass.
- Existing portal pages and submission behavior pass regression tests.
- The integration is exercised in an isolated environment with synthetic data.
- Deployment, monitoring, rollback and operational ownership are documented.
- Live rollout is separately authorized and verified.

**Current result:** Baseline audit recorded. Integration itself remains unimplemented and unverified.


## 11. Follow-up verification — 2026-11-26

### Repository discovery
- The connected GitHub installation search for `ilam` returned `maytyafx-debug/ilam-shooting` as the only matching installed repository.
- A broader connected-repository search for `METATYA` returned the Sports OS and other METATYA repositories, but no separately named Ilam federation administration repository.
- This is a bounded search result, **not proof that no such repository exists**. The internal administration application's repository identity remains unresolved and must not be guessed.

### Portal handler verification
- `functions/api/submit.js` reads `BOT_TOKEN` and `CHAT_ID` from server environment variables and forwards submitted form fields to Telegram.
- It currently has no Sports OS API call, tenant binding, authenticated user context, or persisted Sports OS record creation in the inspected handler.
- Preserve this handler's behavior until a tested adapter is ready. Do not copy Telegram credentials or submitted personal data into the Sports OS repository or test fixtures.

### Sports OS readiness constraints
- The repository README confirms the shared Next.js/Supabase foundation and server-side active-membership validation for tenant-scoped requests.
- The README also states that several planned business capabilities and portals are not complete.
- The README explicitly warns that live Supabase schema/history still requires read-only reconciliation and that CI success does not authorize live migrations.
- It also describes the current Netlify deployment as private/team-SSO and says public release or real athlete data use is not permitted before security verification.
- For the integration-baseline commit `159930195120b461dc4b5e183628c6549c07c7ba`, GitHub reported no combined status entries; the commit-linked workflow query returned successful `CI` and `Migration replay and security integration` runs. These checks validate the repository workflow only, not portal-to-Sports-OS runtime integration.

### Current decision
The only evidenced pilot candidate in connected repositories is the independent `ilam-shooting` public portal, but its corresponding authorized administration tenant and system-of-record ownership are not established. The internal administration repository was not discoverable in the connected repository search. Therefore the next implementation step is **not** to invent or provision a tenant: it is to identify the exact administration repository/tenant owner and confirm whether this portal is the intended pilot. Once confirmed, implementation can proceed in the existing integration PR/branch without creating parallel tracking work.
