# METATYA Talent Marketplace — Architecture Proposal

**Status:** Initial implementation proposal on `feat/talent-marketplace-foundation`. Not production-ready.
**Product boundary:** A public, sport-agnostic marketplace module inside METATYA Sports OS.
**Database status:** The SQL in `supabase/proposals/` is a non-executable proposal. It is not in `supabase/migrations/` and has not been run.

## Product responsibilities

- Discover public athlete profiles across all sports and disciplines.
- Let an authenticated user create an athlete profile using the shared Supabase Auth account.
- Let sponsor organizations register and submit verification details.
- Let verified sponsors send sponsorship requests to eligible public athletes.
- Maintain a private sponsorship negotiation/contract record for the two parties.
- Record the commercial commission terms only after the platform's fee policy has been approved.

The module is not owned by any single sport module and does not depend on a tenant membership.

## Identity and authorization

- Authentication uses the existing Supabase Auth account and server-side `auth.getUser()`.
- `public_athlete` is a global marketplace product role, not a `sports_tenant_memberships.role`.
- `sponsor` is resolved only when a sponsor profile exists and its server-controlled verification status is `verified`.
- Marketplace roles are resolved from server-owned profile rows; do not trust `user_metadata` for authorization.
- The existing tenant RBAC and tenant resolver remain unchanged.
- RLS is enabled and forced on all three new tables.
- No service-role key is added to browser code.

## Data model

### `sports_market_athletes`
One profile per Auth user. Sport and discipline are text/taxonomy-ready fields, so the model is not tied to a specific sport. Public fields include display name, sport, city, biography, achievements, records, and sponsorship pitch. No personal email, phone, home address, or date of birth is included.

### `sports_market_sponsors`
One organization profile per Auth user. Sponsor profiles are private to their owner. Verification is controlled by an authorized platform operator; users cannot self-verify.

### `sports_market_contracts`
A sponsorship request and contract lifecycle record connecting one athlete and one sponsor. It includes proposal terms, amount/currency, lifecycle status, and commission snapshots. Athlete and sponsor can read only records in which they are participants. Initial client policy permits creation of a request by a verified sponsor; contract status changes and commission calculation require a later controlled workflow.

## Public visibility and safeguarding

- Public discovery requires `published`, `public`, and `verified` profile state and excludes under-18 profiles in the initial release.
- Under-18 profiles are forced to private/draft; the initial release does not publish them or allow sponsor requests to them.
- Age-band self-declaration is not proof of age. Production onboarding must include an appropriate age/guardian verification process before any minor-facing marketplace feature is enabled.
- No direct contact details are displayed publicly.
- A future minor-athlete workflow must be guardian-mediated, consent-based, audited, and separately approved before implementation.
- Results/records copied into the marketplace are claims unless independently verified. Future integration should reference approved Sports OS result records rather than silently treating free-form JSON as official results.

## Route and API surface

- `/marketplace`: discovery, filters by sport/city, email signup, athlete profile, sponsor onboarding, sponsorship request UI.
- `GET /api/marketplace/athletes`: public verified athlete discovery.
- `POST /api/marketplace/athletes`: create/update the authenticated user's profile.
- `GET|POST /api/marketplace/sponsors`: read/create the authenticated user's sponsor profile.
- `GET|POST /api/marketplace/contracts`: read participant contracts and create a sponsorship request as a verified sponsor.

## Deployment and activation gates

1. Restore and reconcile the repository's historical Supabase migration sources first.
2. Review the SQL proposal and adapt it to the reconciled schema.
3. Test schema, grants, RLS, and negative authorization cases in an isolated Supabase-compatible environment.
4. Implement a controlled operator verification process for athletes and sponsors.
5. Implement guardian consent and age verification before any minor's profile is published or sponsor contact is enabled.
6. Implement contract status transitions, audit trail, commission calculation, refunds/disputes, and financial reconciliation.
7. Run lint, typecheck, unit tests, integration tests, build, and staging smoke tests.
8. Obtain explicit owner approval before applying any database migration or changing production configuration.

## Explicit non-actions in this phase

- No live database DDL, migration, policy, grant, row, or Auth setting was changed.
- No existing table or tenant role was modified.
- No production deployment or migration was performed.
