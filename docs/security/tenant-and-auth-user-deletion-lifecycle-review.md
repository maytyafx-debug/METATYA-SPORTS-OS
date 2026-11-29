# Tenant and Auth-user deletion lifecycle review

Status: scoped source review; no live database access or mutation in this step.
Branch: `security/parallel-hardening-prep-20261126`
Date: 2026-11-29

## Evidence reviewed

- `supabase/migrations/20261117090249_sports_multitenancy_core.sql`
- `app/api/tenancy/route.ts`
- `lib/tenancy/resolve-tenant.ts`
- Prior documented scoped route inventory in `docs/security/service-role-access-inventory.md`
- Prior documented live catalog snapshot and membership lifecycle review.

## Confirmed deletion semantics in the core schema

The initial tenant schema defines:
- `sports_tenant_memberships.tenant_id -> sports_tenants.id ON DELETE CASCADE`
- `sports_tenant_memberships.user_id -> auth.users.id ON DELETE CASCADE`
- `sports_tenants.created_by -> auth.users.id ON DELETE SET NULL`

Consequences:
1. Hard deletion of a tenant cascades to all its membership rows.
2. Hard deletion of an Auth user cascades to that user's membership rows across tenants.
3. The creator reference is nulled when the Auth user is deleted.
4. The original schema does not provide a retained membership-event history or soft-delete state for the tenant-user relationship.

The tenancy read routes only expose active memberships joined to active tenants; they do not provide a deletion lifecycle. The resolver similarly requires active membership and active tenant. These are read/authorization paths, not deletion writers.

## Scope limitation

In the source paths reviewed for this task, no tenant deletion/archive endpoint or Auth-user deletion endpoint was confirmed. This is not proof that no such writer exists elsewhere in the repository, in an external admin console, an operational script, or a connected identity-management workflow. A complete repository-wide writer inventory is still a release prerequisite. The existing service-role inventory must be extended with every Auth Admin API call, direct tenant DELETE, SQL maintenance script, and external administrative workflow.

## Recommended lifecycle policy

### Tenant lifecycle
- Treat tenant archival/suspension as the normal lifecycle operation.
- Do not hard-delete a tenant as part of ordinary offboarding.
- Retain tenant and membership identities; set tenant status to `archived` (or `suspended` when temporary) through a narrowly authorized operation.
- Keep memberships and immutable lifecycle events for audit and recovery. Authorization must reject archived/suspended tenants even while historical rows remain.
- If legal/data-retention requirements ever require hard deletion, define it as a separate break-glass workflow: documented approval, verified backup/restore point, dependency inventory, explicit retention/legal-hold check, immutable external audit record, and post-delete verification. It must not be an implicit cascade triggered by a generic tenant delete endpoint.

### Auth-user lifecycle
- Do not use Auth-user hard deletion as the ordinary account deactivation mechanism when the account has tenant memberships.
- Prefer disabling/signing out the identity and changing its tenant memberships through an explicit, audited leave/suspend/revoke workflow. Preserve the Auth identity or a non-reversible pseudonymous subject reference as required by retention policy.
- If a user requests account erasure, first enumerate all tenant memberships and ownership. Require transfer/replacement of any active owner role before removal. Apply an approved privacy-erasure policy to personal data while preserving only legally permissible, minimized audit evidence.
- Because the current FK is `ON DELETE CASCADE`, any Auth Admin deletion would erase membership rows unless the FK and workflow are deliberately redesigned. Do not invoke Auth Admin deletion before that redesign and a tested retention strategy.

## Required forward-only migration design changes

1. Do not simply change FK delete actions in-place without preflight. Inventory dependent rows, existing Auth deletion behavior, and all callers first.
2. Add append-only membership lifecycle events before cutting over writers; do not fabricate historical event records.
3. Define a tenant archive operation that locks the tenant row, checks the actor's active owner/admin authorization inside the transaction, updates tenant status, and appends an event atomically.
4. Define member leave/suspend/reinstate/role-change operations that preserve the membership row and append an event atomically.
5. Require owner transfer before owner suspension, leave, or role demotion; serialize all active-owner-set changes under one tenant-scoped lock.
6. Keep Auth deletion outside the ordinary tenant lifecycle API. If hard deletion is approved for a specific privacy request, require a dedicated orchestrated workflow with explicit impact report and retention controls.
7. Do not add a trigger bypass keyed only by a caller-set session variable. Any exceptional deletion mechanism must have a demonstrably restricted database privilege boundary and auditable authorization.
8. Add post-cutover checks proving tenant archive retains membership rows and event history; ordinary Auth deactivation retains membership rows; cross-tenant isolation remains intact.

## Acceptance scenarios

- Archiving a tenant blocks new access but retains its tenant and membership rows.
- Suspending a tenant is reversible only by an authorized owner/admin workflow and is audited.
- Removing the sole active owner is rejected until ownership is transferred.
- Concurrent archive and membership mutation serialize and produce consistent audit events.
- Ordinary user deactivation does not cascade-delete memberships.
- Auth hard-delete is blocked or routed through the separately approved erasure workflow.
- An account-erasure workflow handles multi-tenant memberships and owner transfer before any destructive step.
- Tenant archival and membership events remain queryable by authorized auditors without exposing private member data.

## Gate

The FK cascade behavior is confirmed from source. Actual Auth-user deletion behavior and all tenant deletion writers are not fully established by this scoped review. Before any executable migration, complete the repository-wide and operational writer inventory, decide the retention/erasure policy, and test the proposed FK/workflow transition in an isolated restored database. No live DDL/DML/ACL/RLS change, Auth mutation, test run, merge, or deployment occurred.
