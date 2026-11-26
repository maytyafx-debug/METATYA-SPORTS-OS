# METATYA Sports OS — Tenant Security Contract

**Status:** Proposed code and migration hardening; not yet applied or runtime-verified.
**Proposed migrations:** `20261119120000_sports_tenant_security_alignment.sql` and `20261119150000_sports_member_history_hardening.sql`.
**Migration gate:** The live Supabase ledger contains applied migrations whose SQL source files are missing from the repository. Restore and reconcile those sources before applying this migration, even in a staging environment.

## Canonical tenant roles

| Role | Members | Events | Results | Membership administration |
|---|---|---|---|---|
| owner | read/create/update/delete | read/create/update/delete | read/create/update/delete | manage |
| admin | read/create/update/delete | read/create/update | read/create/update | manage; cannot create or remove owners |
| referee | read | read | read/create | none |
| coach | read | read/create | read/create | none |
| staff | read/create/update | read/create | read/create | none |
| member | no general member-record access | read | read | none |

The member role does not receive access to the general sports_members directory because the current data model has no verified link from a membership account to a specific athlete record. A future athlete portal must add an explicit, consent-aware account-to-athlete relationship before enabling self-service access.

## Enforcement layers

1. The Next.js API resolves the authenticated Supabase user on every request.
2. The requested x-tenant-id is only a selector; it is never trusted as proof of membership.
3. The resolver requires an active membership and an active tenant.
4. API role checks use lib/tenancy/permissions.ts.
5. PostgreSQL RLS independently checks the same tenant and role contract.
6. The proposed timestamped migration forces RLS on the five core tenant tables.
7. A private, fixed-search-path helper is used by policies to avoid recursive membership-table RLS checks. Its execution is revoked from PUBLIC and anon and granted only to authenticated.
8. Tenant identity on sports records and the identity pair on memberships are immutable.
9. A tenant cannot lose its last active owner through membership update/delete.

## Sensitive member data boundary

The live member table contains direct-contact and date-of-birth fields. RLS is row-level and does not hide individual columns. Therefore, broadening directory read access without a separate field boundary would expose private columns through direct Data API queries.

The proposed follow-on migration:
- Copies `phone` and `birth_date` into `sports_member_private` without deleting the source values.
- Restricts private-field access to owner/admin until a more granular qualified-professional permission model is approved.
- Limits authenticated access to `sports_members` to non-sensitive directory columns.
- Keeps the original columns in place for rollback; they are no longer granted to authenticated users.
- A separate follow-on migration forces RLS on `sports_member_history`, revokes anon access, and limits authenticated access to select/insert under owner/admin policies.

This is a proposed migration only. Verify copied row counts, column grants, RLS behavior, rollback, and API compatibility in an isolated database before applying it anywhere with real data.

## Important boundaries

- Tenant creation and first-owner bootstrap are not exposed as a public API in this change. They remain a controlled operator/onboarding task.
- No service-role key is introduced into browser code.
- This change does not implement result approval, full audit logging, invitations/email delivery, per-event referee assignments, or a complete athlete self-service portal. Those remain separate, explicitly scoped work.
- The RLS contract permits a referee to read tenant-wide member/event/result records and insert results. If referees must be restricted to assigned events, a future event-assignment relation and policies are required before that workflow is enabled.
- Admin can manage non-owner memberships but cannot create, demote, or delete an owner. Only an owner can administer owner membership.
- Admin cannot delete events or results. Owner-only deletion is intentionally conservative.

## Verification gates

- npm run typecheck
- npm run lint
- npm run test:security
- npm run build
- Isolated PostgreSQL/Supabase integration tests for positive and negative RLS cases
- Restore drill in a compatible isolated environment
- Production migration review and explicit owner approval

A successful TypeScript/CI run is not proof of database policy correctness. Do not mark this contract operational until the isolated RLS tests and restore drill pass.


## Organizational hierarchy (additive migration)

Migration `20261124200000_sports_tenant_hierarchy.sql` adds `parent_tenant_id` and `organization_type` to `sports_tenants`. It supports a province → discipline federation/county → club tree while retaining the existing tenant IDs and globally unique slugs. The existing Ilam root is classified as `province` by slug; no second root tenant is created.

**Authorization rule:** hierarchy is organizational metadata, not an authorization shortcut. A membership in the provincial tenant does not grant access to a county, discipline federation, or club. Every API request still resolves a direct active membership for the selected tenant. Any future delegated administration must be introduced as an explicit, separately tested capability rather than implicit parent membership.

The migration prevents self-parenting and cycles, uses a restrictive self-FK so parents with children cannot be deleted, and adds an isolated replay assertion for a province → county → club chain plus a negative cycle test. It has not been applied to the live Supabase project.


## Implementation drift audit — 2026-11-26

The table above remains the proposed target contract and must not be interpreted as proof of current enforcement. The integration branch currently implements the following application-level capability state in `lib/tenancy/permissions.ts`, confirmed by `tests/tenant-permissions.test.ts`:

- `owner` and `admin`: read/create/update members, events, and results; manage memberships. Hard-delete capabilities are denied.
- `referee`: read members/events/results and create results; no membership administration.
- `coach`, `staff`, and `member`: currently have no application capabilities; tests assert denial for all listed read/create helpers.
- Unknown or malformed roles are denied.

This is a documented mismatch, not an approved change to the target policy. Before granting the proposed coach/staff/member capabilities, reconcile every affected API handler, management page, and database RLS policy, then add positive and negative cross-layer tests. The owner-delete statement in the target table also conflicts with the current deny-all hard-delete tests; hard deletion remains disabled until a separately reviewed lifecycle/soft-delete design is approved.

**Operational status: NOT VERIFIED.** This contract must not be marked operational until isolated RLS tests, API/page authorization coverage, and a restore drill pass.

 
### Additional cross-layer evidence

The current members, events, and results route handlers enforce the application helpers before querying through the authenticated tenant client. The tenant-security migration's RLS role arrays are broader than those helpers for coach/staff/member. In addition, the members route selects and inserts `sport_catalogue_id`, `membership_number`, and `category`, but the migration's authenticated column grants omit those fields. Treat these as unresolved API/RLS contract defects; do not infer runtime success from the migration replay CI. No live database was queried or changed during this source review.
