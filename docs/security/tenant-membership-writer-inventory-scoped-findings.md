# Tenant and membership writer inventory — scoped source findings

Status: source-only inventory; not a claim of exhaustive runtime writer coverage.
Branch: `security/parallel-hardening-prep-20261126`
Date: 2026-11-29

## Files directly inspected

- `app/api/sports/member-accounts/provision/route.ts`
- `app/api/sports/member-accounts/route.ts`
- `app/api/sports/members/route.ts`
- `app/api/sports/member-self-service/route.ts`
- `app/api/tenancy/route.ts`
- `lib/tenancy/resolve-tenant.ts`
- `scripts/manual/bootstrap_ilam_football_tenant.sql`
- `supabase/migrations/20261117090249_sports_multitenancy_core.sql`

## Confirmed writer/read-path matrix

| Surface | Observed operation | Classification |
| --- | --- | --- |
| `POST /api/sports/member-accounts/provision` | Auth Admin `createUser`; membership INSERT; compensating membership DELETE; Auth Admin `deleteUser` | Privileged multi-step writer |
| `GET /api/sports/member-accounts` | Reads membership role/user data | Read-only in inspected handler |
| `POST /api/sports/member-accounts` | Reads membership data before account-link operation | Membership read; no membership mutation observed in inspected handler |
| `app/api/sports/members/route.ts` | No tenant-membership or tenant-table mutation token found in inspected source | Not a membership/tenant writer in inspected handler |
| `app/api/sports/member-self-service/route.ts` | No tenant-membership or tenant-table mutation token found in inspected source | Not a membership/tenant writer in inspected handler |
| `GET /api/tenancy` | Reads active memberships joined to active tenants | Read-only |
| `lib/tenancy/resolve-tenant.ts` | Resolves authenticated user's active membership and tenant | Read-only authorization helper |
| `scripts/manual/bootstrap_ilam_football_tenant.sql` | Inserts tenant; updates tenant; inserts owner membership | Privileged/manual bootstrap writer |
| `20261117090249_sports_multitenancy_core.sql` | Creates tenant and membership tables and their FK cascade semantics | Schema writer, not runtime lifecycle API |

## High-priority correctness findings

### 1. Provisioning rollback deletes the newly created Auth identity

The provisioning handler creates an Auth user, inserts a membership, then inserts the member-account link. If membership insertion fails, it calls Auth Admin `deleteUser(userId)`. If account-link insertion fails, it attempts membership DELETE and then Auth Admin `deleteUser(userId)`.

This is a compensating multi-system workflow, not an atomic transaction. The handler does not check or surface the result of the compensating membership DELETE before deleting the Auth identity. The Auth-user FK currently cascades membership deletion, so the Auth delete can itself remove the membership row even if the explicit membership DELETE failed. This makes the deletion-retention policy directly relevant to this ordinary provisioning path, not only to account-erasure requests.

Required redesign:
- Prefer a staged provisioning state machine with durable operation/idempotency key and explicit cleanup state.
- Do not use generic Auth-user hard deletion as routine rollback once membership/audit history must be retained.
- If a just-created identity must be compensated before it has been exposed, use a separately reviewed provisioning-cancellation state and preserve an auditable event; any actual Auth deletion must be narrowly scoped and its result verified.
- Ensure partial failures are retryable and observable; never silently ignore cleanup errors.

### 2. Bootstrap script is an additional privileged tenant writer

The manual bootstrap script inserts a tenant, updates tenant attributes, and inserts an owner membership. It is not governed by API route authorization. It must be treated as a controlled operational writer with explicit operator identity, idempotency, preflight, and postcondition checks.

Before lifecycle enforcement is deployed, inventory all copies/forks and runbooks that may invoke this script. Its tenant UPDATE must be reviewed against the intended tenant immutability/archive policy; its membership INSERT must participate in the same active-owner serialization protocol as every other owner-set mutation.

### 3. No lifecycle endpoint was confirmed in inspected API paths

The inspected tenancy route and resolver are read-only. No dedicated archive, suspend, leave, reinstate, owner-transfer, role-change, or tenant-hard-delete endpoint was confirmed in the inspected paths. This is a bounded finding, not proof that no such writer exists elsewhere.

## Required unified authorization and lifecycle matrix

- Tenant create/bootstrap: controlled server/operator path; record initiating operator and tenant creation event.
- Tenant rename/configuration: active owner/admin only; tenant-scoped authorization rechecked within the write transaction.
- Tenant suspend/archive: active owner/admin with explicit policy; preserve tenant, memberships, and event history.
- Membership invite/provision: owner/admin; verified identity workflow; idempotent request; atomic membership + event; no caller-supplied actor identity.
- Membership leave: self-service for the subject, except last active owner; owner transfer required first.
- Membership suspend/reinstate/role change: owner/admin; same tenant lock protocol; append-only event in same transaction.
- Owner promotion/demotion/removal: owner-only or explicit owner governance policy; serialize all active-owner-set mutations with the same tenant lock.
- Auth deactivation/erasure: separate identity lifecycle workflow; never rely on FK cascade as normal cleanup.
- Tenant hard delete: exceptional, separately approved retention/erasure workflow; not an ordinary API operation.

## Remaining inventory gaps

This pass does not prove coverage of:
- every route file in the repository;
- all dynamic or indirect Supabase query builders;
- all SQL migrations, archived SQL, CI fixtures, and deployment scripts;
- external Supabase Dashboard SQL/editor actions or Auth Admin console actions;
- operational scripts run outside the repository;
- other service-role clients, scheduled jobs, edge functions, or future integrations.

A repository-wide automated scan plus manual review of all matches is still required before calling the writer inventory complete. Live catalog inspection and Auth Admin audit logs were not queried in this step.

## Release gate

Do not apply lifecycle triggers, revoke service-role grants, change FK delete actions, or cut over provisioning until:
1. all direct and indirect writers are enumerated;
2. the provisioning saga is redesigned for idempotent, auditable failure recovery;
3. bootstrap is incorporated into the same tenant lock and event contract;
4. Auth deletion/erasure policy is approved;
5. isolated replay and failure-injection tests prove atomic state/event behavior and safe retries.

No live DDL/DML/ACL/RLS write, Auth mutation, test execution, merge, or deployment occurred.
