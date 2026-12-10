# METATYA SPORTS OS — Central Core Architecture

## Product boundary

METATYA SPORTS OS is one unified platform with a shared central core and isolated sport domains. Sport domains reuse platform services but keep their own operational data, workflows, permissions, public content, and management surfaces. This is not a collection of unrelated deployments or a shared cross-sport data pool.

## Canonical implementation

- Route: `/core` — central core overview.
- Registry: `lib/sports-os/core-registry.ts` — canonical module catalogue, sport-domain catalogue, sport capability areas, and explicit verification states.
- UI: `app/core/page.tsx` — renders its module and sport navigation from the canonical registry; it must not maintain a second hard-coded module catalogue.

## Central core layers

### Governance
1. Identity & Access — accounts, authentication, roles, permissions.
2. Organization Management — federations, provincial boards, units, clubs, centres.
3. Tenant & Domain Isolation — organization and sport boundaries for data and access.

### Shared platform services
4. Security & Audit — policy enforcement, audit events, traceability.
5. Workflow Engine — requests, review, assignment, approval, rejection, publication.
6. Data Core — canonical data contracts, validation and relationships.
7. Files & Documents — upload, storage, retrieval and access control.
8. Notifications — in-app and permitted outbound notifications.
9. API Gateway & Integrations — controlled service interfaces.
10. Analytics & Reporting — operational and management reporting.
11. Core Configuration — platform and organization configuration.
12. Sports Directory — sport catalogue and domain registration.

### User experience
13. Public Portal Management — public content and approved publication.
14. User Services — profiles, requests and request tracking.

### Commercial services
15. Subscription & Services — plans, entitlements and service allocation.

## Sport domains

The initial domains are:
1. Shooting — `/portal` (first product).
2. Football — `/football`.
3. Volleyball — `/volleyball`.

Each sport domain must remain independently addressable and isolated. Shared core services may be reused, but a user or administrator must not gain cross-sport data access merely because the modules share an application.

## Reusable sport capability catalogue

The initial capability map for each sport includes:
- Athletes, coaches and referees.
- Clubs, centres, teams and rosters.
- Competitions, registration, results and rankings.
- Training, talent identification and progression.
- Facilities and reservations.
- Fees and payments.
- Honors, certificates and Hall of Fame.
- Correspondence, finance and assets.
- News, announcements and public portal.
- Reports, analytics, users and permissions.

A capability's presence in this catalogue is an architectural definition, not evidence that its workflow is implemented.

## Operational verification contract

A module is not operational merely because a route, card, database table, registry entry, or status flag exists. Mark a workflow `verified_operational` only after an end-to-end test demonstrates, in a safe non-production environment:

1. Authorized manager login.
2. Create or submit a real test record.
3. Validate and save the record.
4. Retrieve the saved record.
5. Complete the relevant review/approval workflow.
6. Confirm the permitted public or downstream result.
7. Confirm unauthorized roles and other sport tenants cannot access restricted data.

Until that evidence exists, the canonical registry must retain `not_verified` or `foundation_only`. Never infer operational completion from UI presence.

## Change and release boundaries

- Inspect existing modules before creating replacements.
- Reuse existing working modules; do not duplicate them.
- No production database, live records, credentials, or production settings are changed by this architecture foundation.
- No merge or production publication is implied by the presence of this branch or pull request.
- Each sport's implementation and release must be verified independently.
