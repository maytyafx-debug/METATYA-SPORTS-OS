# Tenant membership lifecycle — migration preflight review

Status: read-only source review; no executable migration and no live changes.
Branch: `security/parallel-hardening-prep-20261126`
Review date: 2026-11-29

## Scope

Reviewed the exact branch sources:
- `supabase/migrations/20261117090249_sports_multitenancy_core.sql`
- `supabase/migrations/20261119120000_sports_tenant_security_alignment.sql`
- `supabase/migrations/20261128110000_member_history_acl_and_encrypted_private_sidecar.sql`
- `supabase/migrations/20261128133000_member_private_authenticated_write_rpc.sql`
- `docs/security/tenant-membership-lifecycle-remediation-design.md`

This is a source-level review only. It does not establish the current live catalog beyond the separately documented read-only snapshot.

## Confirmed source facts

1. The core migration creates `sports_tenant_memberships` with unique `(tenant_id,user_id)`, composite unique `(id,tenant_id)`, and an FK from `tenant_id` to `sports_tenants` with `ON DELETE CASCADE`. Its original role check omits `referee`; the later alignment migration adds it.
2. The historical alignment migration defines `sports_prevent_tenant_change()` and attaches it to membership UPDATE, protecting `tenant_id` and `user_id`.
3. The same historical migration defines `private.prevent_last_active_owner_removal()` and attaches it to membership UPDATE or DELETE. It locks by tenant only when an existing active owner is being removed or demoted. It does not serialize owner INSERT/promotion with removals.
4. The 2026-11-28 member-history/sidecar migrations do not implement tenant-membership lifecycle operations. Their helper `private.has_active_tenant_role(uuid,text[])` is an authorization helper for authenticated actors, not a complete lifecycle transaction boundary.
5. The historical alignment migration is broader than membership lifecycle and must not be replayed wholesale. Its source and live compatibility issue are documented in the lifecycle design.

## Migration blockers / correctness gaps

### A. Owner-set concurrency is not uniformly serialized

The historical guard locks only the removal path. Owner creation and promotion do not take the same tenant lock. A removal racing with a promotion can therefore evaluate owner-set state under different serialization rules. The forward design must make every operation that changes the active-owner set acquire the same transaction-scoped tenant lock before evaluating or changing that set.

Required covered operations: INSERT active owner; UPDATE into/out of active owner; DELETE active owner. The final invariant must be checked after acquiring the lock.

### B. Tenant cascade deletion conflicts with a naïve last-owner trigger

The core schema declares membership `ON DELETE CASCADE` when a tenant is deleted. A trigger that blindly rejects deletion of the last active owner can also reject the parent tenant's intentional cascade, depending on trigger execution context. The remediation must define tenant lifecycle explicitly before enabling a universal membership DELETE guard.

Safe default: tenant removal is not a normal membership operation; archive/suspend the tenant and retain membership/audit rows. If hard tenant deletion is a supported administrative operation, it needs a separately authenticated, auditable, narrowly scoped deletion protocol that does not create an accidental bypass for ordinary callers. Do not add an ad-hoc session GUC bypass unless its trust boundary and privilege restrictions are proven.

### C. Service-role direct writers remain a separate trust boundary

The known provisioning route uses service-role direct table writes. RLS policies do not constrain service_role when it bypasses RLS. Database triggers can still enforce structural invariants for ordinary service-role SQL, but a trigger cannot infer a trustworthy human actor from `auth.uid()` when the service-role request has no authenticated database JWT context.

The implementation must explicitly distinguish:
- authenticated actor operations, deriving actor from `auth.uid()` and rechecking active owner/admin membership in the transaction;
- trusted server provisioning operations, recording a server/service actor plus the initiating owner/admin identity from a verified server-side authorization decision.

Do not accept arbitrary actor UUIDs from an untrusted API caller. Do not expose a SECURITY DEFINER function with unrestricted EXECUTE to authenticated or public roles.

### D. Append-only history needs a complete privilege contract

A membership-event table alone is insufficient. Its design must specify table/schema ownership, RLS posture, table and column grants, sequence/identity behavior, function EXECUTE grants, and how service_role appends without being able to UPDATE/DELETE/TRUNCATE. Trigger-generated events must be in the same transaction as the membership mutation. Failed event insertion must roll back the state change.

### E. Referential and identity deletion policy needs alignment

The core schema cascades membership deletion from both tenant and auth-user deletion. This conflicts with a retained membership lifecycle and immutable audit trail unless deletion behavior is explicitly designed. Before changing FKs, enumerate existing dependent rows and Auth deletion workflows. A migration must not silently convert cascades or delete historical rows. Prefer a reviewed soft lifecycle for tenant/user relationships and retention policy for audit events.

## Forward migration design requirements

A new migration, with a unique timestamp, must be narrowly scoped and forward-only. It should not modify or replay the historical 20261119120000 file.

Minimum implementation sequence, subject to isolated replay:
1. Preflight assertions for required relations, columns, constraints, role/status values, and absence/presence of objects with expected definitions. Fail closed on drift.
2. Resolve tenant/user hard-delete semantics before installing a last-owner guard that could break cascades.
3. Create the append-only membership event relation with tenant-consistent composite FK and non-sensitive allowlisted metadata.
4. Add lifecycle metadata only after confirming all current writers tolerate it; avoid fabricated historical event backfill.
5. Add a shared tenant lock protocol for all active-owner-set mutations, including inserts and promotions.
6. Enforce immutable `tenant_id` and `user_id` on UPDATE regardless of RLS/service role.
7. Provide narrowly scoped transaction operations for authenticated lifecycle changes and separately defined trusted provisioning.
8. Revoke direct authenticated membership INSERT/UPDATE/DELETE only as part of a coordinated cutover of every known caller; do not strand the current provisioning route.
9. Add append-only grants and event atomicity enforcement.
10. Include postconditions that assert exactly one expected trigger/function/policy contract and verify no unexpected direct grants remain.

## Isolated acceptance tests required before any live approval

- Concurrent last-owner removals: second transaction fails and at least one owner remains.
- Concurrent owner promotion/insert versus removal: operations serialize; tenant retains an active owner.
- Tenant hard-delete/cascade behavior follows the explicitly approved policy.
- Auth-user deletion behavior cannot silently erase membership history.
- Identity mutation rejected for authenticated and service-role writers.
- Event UPDATE, DELETE, and TRUNCATE rejected for application roles.
- Event insert failure rolls back membership state and lifecycle version.
- Authenticated operation derives actor from `auth.uid()`; forged actor input is ignored/rejected.
- Service provisioning event attributes initiating actor and service actor distinctly.
- Cross-tenant membership/event references fail.
- Duplicate idempotency key does not create a second event.
- Existing member-private helper/RPC privileges remain unchanged.

## Current gate

Do not write or apply production SQL until the tenant and Auth-user deletion semantics, all service-role writers, and the live/source migration provenance are reconciled. The current repository evidence supports preparing a candidate migration only after those decisions are explicit. No SQL was executed; no live DDL/DML/ACL/RLS write, test run, merge, or deployment occurred in this review.
