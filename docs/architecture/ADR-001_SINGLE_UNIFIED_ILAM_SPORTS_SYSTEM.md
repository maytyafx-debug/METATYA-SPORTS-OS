# ADR-001: Single Unified Ilam Provincial Sports System

- **Status:** Accepted
- **Decision date:** 2026-11-23
- **Applies to:** METATYA-SPORTS-OS
- **Implementation status:** Architecture decision recorded; code and operational migration remain in progress.

## Context

The product is being built for the Sports Board of Ilam Province. Earlier descriptions could be interpreted as separate independent systems for individual sports. That is not the intended product boundary.

## Decision

Deliver exactly **one unified Sports OS product** for the Ilam provincial sports organization.

The product consists of two connected portals within the same application and governed platform:

1. **Internal management portal** for authorized board, county/organizational, and operational users.
2. **Public portal** for athletes, families, coaches, and the community.

Both portals use the same application, domain services, identity and authorization contracts, data platform, release lifecycle, and operational governance. They are two user experiences, not separate products or deployments.

Sport-specific capabilities are modules inside this one product. A module may own its specialized workflows, validation, and domain tables, but it must not become a separately deployed or separately governed Sports OS product. Examples include football and volleyball modules.

## Domain and data boundaries

- The provincial Sports OS is the product boundary.
- Sports, disciplines, competitions, teams, athletes, officials, and results are domain entities managed inside the unified product.
- A sport is a classification/domain dimension, **not a tenant and not an independent system boundary**.
- Tenant/organization scoping may remain where required to isolate legitimate organizations, clubs, or delegated administration. It must not be used to create one tenant/system per sport by default.
- All sport modules consume shared identity, permissions, audit, publication, reporting, file, notification, and operational services.
- Public and internal access must remain separated by explicit authorization and publication workflows; a shared product does not mean public access to private records.

## Explicit non-goals

- No separate application, repository, database project, deployment, login system, or public website for each sport.
- No independent product lifecycle for football, volleyball, or another sport within this Ilam product.
- No direct copying or merging of code/schema from the separate volleyball reference project.
- No destructive tenant consolidation, record movement, or live database migration as part of recording this decision.

## Required implementation direction

1. Maintain one application shell and one navigation model with role-aware access to internal and public portals.
2. Place sport modules under the shared Sports OS application and service contracts.
3. Replace sport-specific tenant assumptions (for example, hard-coded football tenant selection) with the approved organization and sport-domain model after data and authorization impact analysis.
4. Keep shared member, event, competition, and result records linked to a canonical sport/discipline catalogue rather than free-text assumptions wherever feasible.
5. Ensure every module uses the same tenant/organization authorization, RLS, audit, publication, and privacy controls.
6. Preserve existing data and migration history. Any schema/data transition requires isolated migration replay, backup/restore evidence, and separate explicit approval before live execution.
7. Treat feature completion as verified only after typecheck, lint, unit/integration tests, security checks, build, and relevant runtime acceptance tests pass.

## Current repository observations

At the time this ADR was recorded:

- The repository already contains one Next.js application with internal management and public portal routes.
- The volleyball module is implemented as routes and APIs inside this repository/application, but its schema and workflows are sport-specific.
- A separate football dashboard route exists inside the same application and currently hard-codes the `ilam-football` tenant slug. This is a product-boundary and domain-model inconsistency to assess; it is not evidence of a separate deployed system.
- The repository has a shared tenant resolver and role capability layer.
- The live database migration history has known source-reconciliation gaps. No live database changes are authorized by this ADR.
- The latest observed CI run on commit `a51cef303e6cebcba8ea1727ce650948fecdb9a8` failed during dependency installation; application typecheck, lint, tests, audit, and build were skipped.

## Acceptance criteria

- Architecture, navigation, API, schema, and operational documentation consistently describe one product.
- No sport is modeled as a separate application/deployment/database by default.
- Sport modules use common identity, organization scope, permissions, audit, and publication services.
- The internal and public portals are part of the same release and use consistent privacy/publication rules.
- Any legacy sport-specific tenant assumptions have a documented migration plan and are changed only with tests and data-preservation safeguards.
- CI and security acceptance gates pass before any release is considered operational.

## Change control

This ADR supersedes earlier wording in this repository wherever it implies one independent system per sport. It does not authorize deployment, live Supabase SQL, production data changes, or changes to the separate volleyball reference repository.
