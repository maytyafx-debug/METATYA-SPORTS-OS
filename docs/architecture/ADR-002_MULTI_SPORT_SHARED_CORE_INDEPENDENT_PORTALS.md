# ADR-002: Shared Sports OS Core with Independent Sport Portals

- **Status:** Proposed for review
- **Decision date:** 2026-12-10
- **Applies to:** METATYA-SPORTS-OS
- **Supersedes:** ADR-001 where it conflicts with this multi-sport product boundary
- **Implementation status:** Architecture/documentation only; runtime routes and tenant isolation are not certified by this ADR.

## Context

The product direction has been clarified: METATYA Sports OS is a reusable platform for multiple sports organizations. Each sport must have its own recognizable public portal, its own management workspace, independent access boundaries, and no visibility into another sport's private records. At the same time, common capabilities must be built once and reused. The platform must not fork into duplicated cores or repeated implementations.

ADR-001 described one unified Ilam product and explicitly treated sport as a non-tenant dimension. That decision no longer matches the approved multi-sport product direction. It remains historical context only where inconsistent with this ADR.

## Decision

Adopt **one shared METATYA Sports OS core with independently addressable sport tenants/instances**.

1. **One platform core:** identity integration, authentication primitives, tenant resolution, role/permission engine, shared records framework, file service, content publication, notifications, audit, reporting, and common APIs are maintained once.
2. **Independent sport spaces:** every sport has its own tenant boundary, public identity, public portal, management workspace, configuration, and authorized users.
3. **Strict data isolation:** every private read/write and every server-side operation is scoped to the resolved sport tenant and verified membership/role. A user from one sport must not gain access to another sport's private records merely by changing a URL, slug, or client-supplied tenant ID.
4. **Reusable modules, not duplicated applications:** common modules are implemented once in the shared core and enabled/configured per tenant. Sport-specific extensions plug into documented contracts and cannot bypass shared authorization, audit, publication, or privacy controls.
5. **Independent lifecycle at the portal boundary:** each sport portal can be linked and branded independently. This does not require a separate repository, duplicated core, or separate Supabase project by default.
6. **Product identity:** the METATYA Sports OS product landing page is distinct from each sport's public portal. A product QR code opens the Sports OS landing page; sport cards then open the relevant independent sport portal.

## Canonical URL and route contract

The following is the canonical route model for the shared application:

| Purpose | Canonical shared-host route | Sport-specific host |
|---|---|---|
| Sports OS product landing | `/sports-os` | product domain root |
| Sport public portal | `/sports/{sportSlug}` | domain root `/` |
| Sport management workspace | `/sports/{sportSlug}/admin` | `/admin` |
| Sport member/athlete account | `/sports/{sportSlug}/account` | `/account` |
| Sport public content | `/sports/{sportSlug}/news` and child routes | `/news` and child routes |
| Sport APIs | `/api/sports/{sportSlug}/...` | same host, same API contract |

### Compatibility rules

- Existing `/portal` remains a compatibility alias for the first Ilam sport portal until its callers and deployment mappings have been migrated and verified.
- Existing `/admin` on the Ilam sport-specific host remains the management entry point; on a shared host, the sport slug must be explicit.
- The root route `/` is host-aware: on a sport-specific domain it resolves to that sport's public portal; on the product domain it resolves to the product landing or redirects to `/sports-os`. Do not let a central gateway replace a sport-specific public homepage.
- No legacy route is removed until internal links, external links, authentication redirects, callbacks, and deployed host mappings have been inventoried and tested.
- Route aliases must resolve to one canonical implementation; do not create duplicate page implementations for aliases.

## Tenant and identity contract

- The sport tenant is resolved from a trusted host-to-tenant mapping or a validated canonical slug. A browser-supplied tenant identifier is a selector, never proof of authorization.
- Server-side authorization verifies authenticated identity, active tenant membership, role, and requested capability on every protected operation.
- Database policies independently enforce tenant scope. Tests must attempt cross-tenant reads and writes, including direct API calls and identifier substitution.
- Public endpoints return only explicitly approved/published fields. Private member data, credentials, internal notes, and unpublished records must never be exposed through public page props, API responses, metadata, logs, or caches.
- Shared authentication infrastructure does not imply shared permissions. Accounts may be recognized platform-wide, but authorization is tenant-specific and must be explicit.
- Tenant configuration, domain mapping, and feature enablement are data/configuration, not permission grants.

## Product rollout order

1. Establish the Sports OS product identity and landing route.
2. Stabilize the first sport portal and its independent management boundary.
3. Verify the shared core and tenant isolation through automated and runtime acceptance tests.
4. Reuse the same core contracts to onboard Volleyball.
5. Reuse the same core contracts to onboard Football.
6. Onboard additional sports without copying the core or weakening tenant isolation.

The first sport is the pilot for reusable architecture. It is not a reason to create a separate codebase or to hard-code its tenant assumptions into shared modules.

## Repository and PR coordination

- PR #72 contains the isolated first-sport portal restoration work; keep its scope and history intact while reviewing it.
- PR #75 contains the central Sports OS gateway proposal. Its root-page change must be reconciled with the host-aware route contract above; it must not overwrite the first sport's public homepage.
- PR #55 contains the earlier public-first/admin route work. Its route behavior must be compared with this canonical contract before reuse.
- Do not merge these PRs blindly or create parallel replacements. Integration must preserve all three bodies of work, resolve root-route ownership, and keep the management workspace at a stable canonical route.
- No production deployment, live database migration, tenant-data mutation, secrets change, or merge is authorized by this ADR.

## Acceptance criteria

Before calling the architecture implemented:

1. A route inventory maps every existing page, API, redirect, callback, middleware rule, and navigation link to the canonical contract.
2. Each sport portal resolves the correct tenant from its configured host/slug.
3. The same shared management UI is scoped to the selected sport tenant without cross-tenant data leakage.
4. Direct API and database tests prove cross-tenant read/write denial.
5. Public/private field separation and publication approval are verified end to end.
6. Login, refresh, logout, password recovery, callback, and role-based redirects work on both shared-host and sport-specific-host forms.
7. Typecheck, lint, unit/integration tests, security tests, production build, and route smoke tests pass.
8. Preview validation is complete before any separately approved production release.

## Change control

This ADR records the target architecture; it does not claim that routes, policies, migrations, or runtime behavior are already implemented. Preserve existing code and data. Any code/schema migration must be additive or demonstrably non-destructive, tested in an isolated environment, and separately approved before production execution.
