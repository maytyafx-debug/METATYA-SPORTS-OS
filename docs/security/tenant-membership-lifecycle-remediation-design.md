# Tenant membership lifecycle — forward-only remediation design

Status: design only; not an executable migration.
Review branch: `security/parallel-hardening-prep-20261126`
Review date: 2026-11-29

## 1. Safety boundary and evidence

This design addresses the lifecycle gap recorded in `docs/security/service-role-access-inventory.md`. No live schema, data, grants, RLS policies, Auth users, or deployment settings are changed. No production migration is authorized.

The prior read-only live catalog snapshot reports that `public.sports_tenant_memberships` has unique `(tenant_id,user_id)`; roles `owner/admin/referee/coach/staff/member`; statuses `invited/active/suspended/left`; and columns `id,tenant_id,user_id,role,status,created_at`. No lifecycle timestamps or event-history table were found. The observed live migration ledger included `20261117090249` and `20261128051545`, but not `20261119120000`.

## 2. Migration provenance: do not replay historical migration

The source file `supabase/migrations/20261119120000_sports_tenant_security_alignment.sql` is broad: in addition to membership triggers and RLS policies, it changes member-private structures, copies existing data, and changes grants/policies on multiple tables.

Because its ID was absent from the observed live ledger while a later ID was present, **do not replay this historical file wholesale**. Source presence does not prove its effects are live. Replaying it could combine unrelated data/ACL changes with lifecycle remediation and misrepresent migration history.

Before implementation, read-only reconciliation must:
1. Fetch the exact source for every migration at/after `20261119120000`, especially the source corresponding to live-applied ID `20261128051545`.
2. Compare source files with the live `schema_migrations` ledger and catalog; identify dependencies, duplicate objects, replaced policies/triggers, and later migrations that assume the missing migration ran.
3. Inventory all tracked and deployed writers, including dashboard-created functions and external integrations where observable.
4. Reconfirm constraints, indexes, triggers, policies, grants, ownership, and function definitions immediately before preparing a migration.
5. Record unresolved provenance as blockers. Never fabricate a migration ledger row or manually mark a migration applied.

The eventual change must be a **new, narrowly scoped, forward-only migration** with a unique timestamped ID. Do not rewrite or delete membership rows to bypass uniqueness. Any prerequisite alignment must be explicit and separately reviewed.

## 3. Proposed lifecycle transition contract

The current status is current state, not history. This policy baseline requires approval before implementation.

| Current | Action / target | Actor and conditions | Outcome |
|---|---|---|---|
| invited | accept | Intended authenticated user; valid, unexpired, single-use invitation proof bound to that identity | active |
| invited | cancel | owner/admin; invitation pending | left; event action `invitation_cancelled` |
| invited | suspend | Not a normal transition; separate security workflow only | reject by default |
| active | voluntary leave | Same authenticated user; owner must first arrange another active owner | left |
| active | administrative suspension | owner/admin; reason required; last active owner protected | suspended |
| active | role change | owner/admin for non-owner roles; owner-only to grant/revoke owner | active, new role |
| suspended | reinstate | owner/admin; reason required; authorization rechecked in transaction | active |
| left | reactivate | owner/admin; explicit reason and fresh policy check; never automatic on login/provisioning | active |
| left | re-invite | owner/admin; new invitation challenge bound to same membership identity | invited |
| any | change tenant_id or user_id | Never allowed | reject |
| any | delete membership | Not a normal lifecycle action; retain row and history | reject by default |

Role rules:
- Keep the existing role set: `owner`, `admin`, `referee`, `coach`, `staff`, `member`.
- Admin cannot create, promote, demote, or otherwise modify an owner membership; owner-only operations are enforced at write time.
- Users cannot grant themselves roles or mutate another tenant's membership.
- Role and status changes are named, auditable actions. If one transaction changes both, record both prior and resulting values.
- The last-active-owner invariant covers every mutation that can remove an active owner, including UPDATE, DELETE, bulk operations, and concurrent writes.

## 4. Data model proposal

### Current state
Keep `sports_tenant_memberships` authoritative and preserve unique `(tenant_id,user_id)`. After compatibility review, add only minimum operational metadata:
- `updated_at timestamptz`, server-maintained for every accepted lifecycle mutation.
- Optional `lifecycle_version bigint not null default 1` for optimistic concurrency and stale-command rejection.

Do not reinterpret `created_at` as a later status-change timestamp.

### Append-only event history
Proposed relation: `public.sports_tenant_membership_events` (name subject to collision/dependency review).

Required fields: immutable event ID; `tenant_id`; `membership_id`; action; prior/resulting role; prior/resulting status; actor user and actor membership IDs where applicable; server timestamp; reason (mandatory for administrative/security actions); server-generated request/correlation ID; idempotency key; allowlisted non-sensitive metadata.

Bind `(membership_id,tenant_id)` to the matching membership with a composite FK. Do not store email, phone, birth date, password, invitation secret, access token, or unnecessary personal data in the event log.

Application roles must not UPDATE or DELETE events. Enforce append-only behavior with database privileges and a database guard, not UI conventions. Retention/export/privacy obligations must be addressed without silently rewriting audit history.

### Invitation proof
Do not store invitation secrets in plaintext in membership or event rows. Use a separate invitation record with a hashed verifier, expiry, one-time consumption timestamp, intended tenant/user/identity binding, and revocation state. Verify authenticated identity; a request boolean is not proof of email ownership.

## 5. Transaction and authorization boundary

Use narrowly scoped database functions or an equivalently strong transactional server boundary. A generic client-writable role/status endpoint is not acceptable.

For authenticated calls:
1. Derive actor from `auth.uid()`; never trust a supplied actor ID.
2. Resolve actor's active membership and tenant status inside the same transaction as the write.
3. Validate action, prior state, requested role/status, authority, reason, invitation proof, idempotency key, and expected lifecycle version.
4. Serialize **all owner-set changes** per tenant with a transaction-scoped lock. The lock must cover owner creation/promotion as well as demotion/suspension/leave/deletion; locking removals alone leaves concurrency gaps.
5. After acquiring the lock, recheck the active-owner count and reject any result with zero active owners.
6. Update the existing membership and append its event in the same transaction. Failure of either must roll back both.
7. Return committed state and event ID. Repeating an idempotency key must not duplicate the transition/event.

For trusted service-role writers:
- Do not expose a general RPC accepting arbitrary actor IDs to `authenticated`.
- Provide a distinct server-only path with explicit service identity/audit semantics, or route all mutations through the authenticated actor contract.
- Keep service-role credentials server-only. RLS does not constrain `service_role` when it bypasses RLS.
- Inventory and migrate every writer before enforcement. Database invariants must remain protected even from privileged writers.

Database enforcement must cover immutable `tenant_id/user_id`, last-active-owner protection for INSERT/UPDATE/DELETE and concurrent owner-set changes, event append-only behavior, tenant consistency, and allowed role/status/action combinations.

## 6. Concurrency and failure contract

- Concurrent removal of the last two owners must serialize; the second operation must observe the committed result and fail if it would leave no active owner.
- Promotion and removal use the same tenant lock.
- A stale lifecycle version returns conflict; it cannot overwrite newer state.
- Same idempotency key returns the original outcome without a second event.
- Event insert failure rolls back the membership update.
- Invalid, expired, replayed, wrong-user, or wrong-tenant invitation proof cannot activate membership.
- Cross-tenant IDs, forged actor IDs, invalid transitions, and unauthorized owner operations fail closed.
- Recovery uses a new authorized transition and event; never delete/recreate membership to compensate.

## 7. Acceptance tests (isolated environment only)

1. Every transition: allowed and denied cases.
2. Identity immutability through authenticated and privileged database paths.
3. Last owner cannot leave, be suspended, demoted, or deleted; one of two owners can be removed but not both.
4. Deterministic multi-session races for two removals and promotion-vs-removal; at least one active owner remains.
5. Stale authorization: actor suspended/revoked before write; operation fails after rechecking.
6. Cross-tenant isolation for membership and events, including known UUIDs.
7. Event atomicity: force event insert failure and assert state/version rollback.
8. Append-only event enforcement for authenticated and service-role application paths.
9. Invitation proof expiry, replay, identity mismatch, tenant mismatch, and valid single use.
10. Idempotency retries and stale-version conflicts.
11. Direct writes, RPCs, API routes, scripts, and external writers cannot bypass invariants.
12. Restore a pre-change backup in isolation, apply intended migrations, and verify constraints, events, grants, and recovery procedure.

Use separate database sessions and explicit synchronization barriers for concurrency tests; sequential unit tests do not prove race safety.

## 8. Rollout sequence (not authorized)

1. Reconcile migration provenance and every writer.
2. Verify restorable backup and test restore in isolation; record restore point and recovery expectations.
3. Add event relation, indexes, and constraints without changing existing membership rows.
4. Add lifecycle metadata. Backfill only facts that can be derived truthfully; do not invent historical actor/time/reason events.
5. Deploy restricted transactional operations and migrate all known callers.
6. Run isolated SQL assertions, API tests, concurrency and cross-tenant negative tests.
7. Verify all writers migrated; monitor/reject legacy direct-write paths.
8. Only after separate explicit authorization, schedule production migration/deployment with reviewed forward-repair and recovery plan.
9. After an authorized rollout, re-query live catalog and ledger. A source commit is not proof of deployment.

Rollback must not delete audit events or restore unsafe direct-write paths; prefer forward repair.

## 9. Evidence limits and next gate

The prior 2026-11-29 read-only review documents the live catalog/ledger observations in `docs/security/service-role-access-inventory.md`. The source migration `20261119120000_sports_tenant_security_alignment.sql` exists on this branch but was absent from the observed live ledger. The exact source for live-applied `20261128051545` is present at `supabase/migrations/20261128051545_sports_member_history_acl_and_private_member_table.sql`; the repository reconciliation record reports a byte-for-byte match (3047 bytes) against the SQL statements stored in the live migration ledger. That migration changes member-history ACLs and creates the legacy public private-member table; it does not add membership lifecycle controls.

No lifecycle migration, event table, RPC, test execution, or production control is claimed to exist as a result of this design.

**Next gate:** finish read-only provenance reconciliation, especially the exact `20261128051545` source and every later migration. Then prepare a narrowly scoped migration and isolated tests. Production changes remain separately gated by explicit authorization.


## 10. Provenance findings incorporated after the first draft

The repository's `docs/MIGRATION_FORWARD_RECONCILIATION_2026-11-28.md` and exact migration sources were inspected after this design was first committed:

- `20261128051545_sports_member_history_acl_and_private_member_table.sql` is recovered source for an already-live migration and is documented as byte-identical to the live ledger's stored statements. Preserve it unchanged; it is not a membership-lifecycle migration.
- `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql` explicitly provides `private.has_active_tenant_role(uuid,text[])` and creates `private.sports_member_private`; it does not create tenant-membership lifecycle history or lifecycle RPCs.
- `20261128133000_member_private_authenticated_write_rpc.sql` depends on that helper and private sidecar. These private-member RPCs are unrelated to membership status/role transitions and must not be repurposed as such.
- The existing reconciliation record establishes a concrete incompatibility in `20261119120000`: the live `public.sports_member_private` has encrypted columns and no `phone` column, while the historical migration's later INSERT references `phone`. Its `CREATE TABLE IF NOT EXISTS` does not transform the existing table. Running it unchanged against a faithful live-schema fixture would fail.
- Therefore the missing membership triggers/policies from `20261119120000` must be extracted, reconciled against current live objects, and introduced only as narrowly scoped forward changes. The historical migration must remain unchanged.

This provenance update does not change the design-only status or authorize any migration execution.
