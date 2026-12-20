# ADR-002: Extensible Module Architecture for METATYA Sports OS

- **Status:** Proposed for review
- **Decision date:** 2026-12-01
- **Applies to:** `METATYA-SPORTS-OS`
- **Scope:** Product architecture and future implementation contracts
- **Relationship:** Extends ADR-001; does not replace the single-unified-product decision.

## Context

METATYA Sports OS must support capabilities that are not fully known at the start of the product. Examples may include professional sponsorship, additional service marketplaces, advanced analytics, or other future programs. These are examples only; naming a capability here does not authorize building, enabling, selling, or collecting data for it.

The product must grow without turning each new capability into a separate application, database project, login system, deployment, or independently governed product.

## Decision

Adopt a **stable shared core with independently managed, contract-bound modules**.

1. METATYA Sports OS remains one unified product, one application, one identity and authorization system, one governed data platform, and one release lifecycle.
2. A module is a bounded capability inside the product. It may own its screens, workflows, domain services, validation, and domain-specific tables, but it must consume shared platform services.
3. Adding, enabling, suspending, or retiring a module must not require rebuilding unrelated modules or changing their data ownership.
4. A module must never create its own tenant by virtue of being a sport, feature, department, or product area. Organization/tenant boundaries remain explicit and are determined by the approved organization model.
5. Public portal, internal management portal, athlete experiences, and future sponsor experiences are role-appropriate surfaces over the same governed platform—not separate products.

## Shared core responsibilities

The core is the sole authority for:

- Authentication, identity lifecycle, account linking, and session policy.
- Organization and tenant resolution, membership, role and capability authorization.
- Audit events, approval workflows, and accountable actor attribution.
- Shared member/athlete, organization, sport catalogue, calendar, event, and publication references where applicable.
- Notifications, file metadata and access policy, reporting primitives, and integration boundaries.
- Security policy, privacy/consent records, retention, backup/recovery governance, and operational health.
- API contracts, module lifecycle, feature availability, and compatibility policy.

A module must not implement a competing identity, authorization, tenant-resolution, audit, or publication mechanism.

## Module contract

Every module must declare a versioned manifest before it can be enabled. The manifest must include:

- Stable module key and human-readable name.
- Module version and supported core API/contract version.
- Lifecycle state: `planned`, `available`, `preview`, `active`, `suspended`, or `retired`.
- Required capabilities/permissions and role mappings.
- Navigation entries and route ownership.
- API/service dependencies and declared events consumed or emitted.
- Data ownership, tenant/organization scope, sensitivity classification, and retention rules.
- Public exposure rules and approval requirements.
- Feature-flag key, rollout scope, and rollback behavior.
- Test suites, migration references, and operational owner.

A module is not considered enabled merely because its route or code exists. The module must be registered, its dependencies must be healthy, and its permissions and rollout policy must allow access.

## Activation and lifecycle rules

- `planned`: design only; no user-facing routes or data collection.
- `available`: implementation is present and passes acceptance gates, but is not enabled for end users by default.
- `preview`: explicitly limited to approved test users/organizations and clearly marked as preview.
- `active`: enabled for the authorized rollout scope.
- `suspended`: access is blocked while data and audit history are preserved.
- `retired`: new activity is disabled; retention, export, and historical access follow approved policy.

Activation is a configuration/authorization decision, not a destructive schema operation. Suspending or retiring a module must never delete its records or silently revoke an organization's lawful access to retained records.

## Isolation and security requirements

- Every tenant-owned record must have a verifiable organization/tenant boundary and corresponding database policy.
- Server-side authorization is authoritative. Client-supplied tenant, role, permission, or module-enabled values are hints only and must never grant access.
- Database RLS, API authorization, and UI capability checks must agree; UI hiding is not security.
- Public data must pass an explicit publication/approval workflow and expose only approved fields.
- Sensitive data must use least-privilege access, purpose limitation, and appropriate encryption/retention.
- Cross-module calls must use documented service contracts; direct writes into another module's private tables are prohibited.
- Module events must be versioned, attributable, idempotent where applicable, and must not contain unnecessary personal data.
- No module may weaken shared security controls to simplify its own workflow.

## Data and migration rules

- Shared entities remain in shared ownership; modules reference them through stable identifiers and approved services.
- Module-specific tables may be grouped by a consistent schema or naming convention, but this does not create a separate database or tenant boundary.
- Migrations must be additive and backward-compatible where feasible, reviewed for RLS, grants, indexes, data retention, and rollback implications.
- Live database migrations require isolated replay, backup/restore evidence, reconciliation with migration history, and separate explicit approval.
- Feature deactivation must not drop tables, delete records, or rewrite shared data.
- No production schema, data, Auth configuration, or environment secret is changed by this ADR.

## Quality gates for every module

A module may move from `available` or `preview` to `active` only after evidence exists for:

1. Typecheck, lint, and production build.
2. Unit and integration tests for its module contract and core-service dependencies.
3. Positive and negative authorization tests, including cross-tenant denial.
4. RLS and API policy review for all data access paths.
5. Audit and approval workflow tests for privileged actions.
6. Public/private data projection and consent tests where relevant.
7. Accessibility and responsive UI checks for its user-facing surfaces.
8. Migration replay and backup/restore evidence if schema changes are involved.
9. Runtime smoke tests on a non-production deployment.
10. Documented rollback, owner, support path, and operational monitoring.

A successful build alone does not mean a module is operational or production-ready.

## Rollout and change control

- New modules are developed behind an explicit feature flag and remain off by default.
- Rollout is scoped by organization and role; global enablement is not the default.
- Changes are delivered through a reviewable branch and pull request.
- Production deployment and live database changes remain separate approval decisions.
- Existing portals and modules must retain their behavior when a new module is disabled.
- Module contracts must be versioned; breaking changes require a compatibility and migration plan.

## Non-goals

- Building a sponsorship product or any other future example as part of this architecture decision.
- Creating one application, repository, Supabase project, deployment, or login system per module.
- Enabling all future capabilities by default.
- Introducing speculative tables or collecting data before a real approved use case exists.
- Replacing the existing organization/tenant model or performing live data migrations.

## Acceptance criteria

- A documented module manifest and lifecycle model exists.
- All modules use shared identity, organization scope, permissions, audit, privacy, and release governance.
- Modules can be enabled or suspended independently without deleting data or destabilizing other modules.
- No module is treated as a tenant or independent product by default.
- Each module has test evidence for authorization, data isolation, and its core-service contracts.
- The public and internal portals remain distinct experiences over the same governed platform.

## Implementation note

The first implementation slice now includes:
- A typed central registry for the 17 current dashboard areas.
- Dashboard navigation and module roadmap views derived from that registry.
- An organization-scoped `sports_tenant_modules` table with fail-closed defaults and RLS.
- An authenticated `GET/PATCH /api/modules` control API. Server-side tenant membership is resolved from the authenticated session; only active owner/admin members may change settings.
- Activation is rejected unless the module lifecycle is `available` or `active`. All current roadmap modules remain `planned`, so none can currently be activated.

This is not yet a complete runtime module platform: the migration has only been added to the repository and must pass isolated replay before any separately approved live rollout; dashboard UI controls and route-level enforcement for individual modules remain follow-up implementation work. A stored setting alone must never be treated as authorization or proof that a module is operational.
