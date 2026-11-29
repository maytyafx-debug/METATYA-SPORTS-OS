# Member-account provisioning database contract

Status: database contract/design only; not an executable migration.
Branch: `security/parallel-hardening-prep-20261126`
Date: 2026-11-29

## 1. Scope and design boundary

This contract specifies the durable database boundary for the provisioning saga in `docs/security/member-account-provisioning-saga-design.md`.

It does not implement the saga, create a migration, change live schema/data/grants/RLS, or authorize Auth Admin operations. It must be reconciled with the live catalog and all writers before implementation.

The database coordinates durable state and atomic relational changes. Supabase Auth remains an external system: Auth creation/invitation cannot participate in a PostgreSQL transaction. Therefore, the database must record intent and reconciliation state rather than claim distributed atomicity.

## 2. Proposed relations

Names are provisional and require collision/dependency review.

### A. `private.sports_member_provisioning_operations`

One row per requested provisioning operation.

| Column | Type | Contract |
| --- | --- | --- |
| `id` | uuid PK | Server-generated opaque operation ID |
| `tenant_id` | uuid NOT NULL | FK to tenant; operation remains tenant-scoped |
| `member_id` | uuid NOT NULL | Composite FK `(member_id,tenant_id)` to `sports_members(id,tenant_id)` |
| `requested_by` | uuid NOT NULL | Authenticated initiating user; FK behavior must preserve audit if Auth user is erased |
| `normalized_email` | text NOT NULL | Restricted PII; never exposed in general audit views |
| `email_fingerprint` | bytea NOT NULL | HMAC fingerprint for scoped duplicate detection; key managed outside DB |
| `idempotency_key_hash` | bytea NOT NULL | Hash of caller key; raw key is never stored |
| `state` | text NOT NULL | Closed state enum/check described below |
| `auth_user_id` | uuid NULL | Provider identity once reconciled; no cascade that deletes operation history |
| `attempt_count` | integer NOT NULL DEFAULT 0 | Nonnegative |
| `lease_owner` | text NULL | Worker instance identity; not a user-supplied actor |
| `lease_expires_at` | timestamptz NULL | Bounded processing lease |
| `next_attempt_at` | timestamptz NULL | Retry scheduling |
| `last_error_code` | text NULL | Safe allowlisted code only; no raw provider message |
| `created_at`, `updated_at` | timestamptz | Server timestamps |
| `completed_at`, `cancelled_at` | timestamptz NULL | Terminal timestamps |

Required constraints/indexes:
- Primary key `id`.
- Composite FK `(member_id,tenant_id)` to the matching member; reject cross-tenant references.
- Tenant FK must not cascade-delete operations. Tenant archive is preferred; hard deletion semantics require a separate retention decision.
- `requested_by` and `auth_user_id` must not use cascading deletion. Use a reviewed RESTRICT/SET NULL plus immutable actor snapshot strategy; never allow identity erasure to erase operation history.
- Unique `(tenant_id,requested_by,idempotency_key_hash)`.
- Index for worker pickup on `(state,next_attempt_at,lease_expires_at)` with a partial predicate for nonterminal states.
- Index `(tenant_id,created_at desc)` for authorized operations view.
- Optional partial uniqueness for unresolved operations by `(tenant_id,email_fingerprint)` only after policy confirms whether multiple member profiles may share one email.
- Check `attempt_count >= 0`; validate all state and timestamp combinations.

### B. `private.sports_member_provisioning_events`

Append-only event log; one event per committed state transition or externally observed side effect.

| Column | Type | Contract |
| --- | --- | --- |
| `id` | uuid PK | Server-generated event ID |
| `operation_id` | uuid NOT NULL | FK to operation, ON DELETE RESTRICT |
| `tenant_id` | uuid NOT NULL | Tenant boundary |
| `event_type` | text NOT NULL | Closed allowlist |
| `from_state`, `to_state` | text NULL | State transition where applicable |
| `actor_kind` | text NOT NULL | `user`, `worker`, `system` |
| `actor_user_id` | uuid NULL | Verified initiating human where applicable |
| `worker_id` | text NULL | Trusted worker identity, never caller supplied |
| `occurred_at` | timestamptz NOT NULL DEFAULT clock_timestamp() | Database timestamp |
| `request_id` | uuid NULL | Server-generated correlation ID |
| `metadata` | jsonb NOT NULL DEFAULT '{}' | Allowlisted, non-sensitive fields only |
| `error_code` | text NULL | Safe allowlisted code |

Constraints:
- Composite FK `(operation_id,tenant_id)` requires a matching unique key on the operation relation and prevents cross-tenant event attachment.
- Event type and actor-kind checks; require actor fields to match actor kind.
- No raw email, phone, date of birth, password, OTP, invitation URL/token, access/refresh token, ciphertext, provider response body, or arbitrary user metadata.
- Index `(operation_id,occurred_at,id)` and `(tenant_id,occurred_at desc)`.
- No UPDATE, DELETE, or TRUNCATE for application roles. Database ownership/maintenance remains a separate privileged governance concern.

### C. Optional private outbox

A separate outbox relation is justified only if worker dispatch cannot reliably poll the operations table. If introduced, it must use unique operation/event keys, lease-based claiming, bounded retries, and no secrets. Do not create a second competing source of truth for saga state.

## 3. State vocabulary and legal transitions

Allowed operation states:
- `requested`
- `identity_pending`
- `identity_verified`
- `membership_pending`
- `membership_created`
- `link_pending`
- `completed`
- `retry_wait`
- `needs_review`
- `cancel_requested`
- `cancelled`
- `failed_permanent`

Only a trusted transition function may change state. A caller must not submit arbitrary `from_state`, `to_state`, actor identity, or timestamps.

The transition function must:
1. lock the operation row (`SELECT ... FOR UPDATE`);
2. verify tenant scope and current state;
3. verify expected version or expected current state to reject stale commands;
4. validate transition-specific preconditions;
5. update state and timestamps;
6. insert the corresponding event;
7. commit both changes atomically.

If event insertion fails, the state update must roll back. Repeated command/event idempotency keys must return the existing result and must not duplicate events.

## 4. Database function boundary

Candidate functions (exact signatures are implementation decisions):
- `public.request_sports_member_provisioning(...)`: authenticated entry point; derives actor from `auth.uid()`, resolves active tenant membership and owner/admin capability inside the transaction, verifies tenant/member relationship, hashes idempotency input server-side or receives only a pre-hashed non-secret key under a reviewed contract, creates/reuses operation and initial event.
- `private.claim_sports_member_provisioning_operation(...)`: worker-only lease claim with bounded expiry and `FOR UPDATE SKIP LOCKED`.
- `private.record_sports_member_provisioning_result(...)`: worker-only state/result update with lease ownership check and atomic event.
- `public.get_sports_member_provisioning_status(...)`: authenticated tenant-scoped status read; return no secret and only minimal PII.
- `public.cancel_sports_member_provisioning(...)`: authenticated manager action; derives actor from `auth.uid()`, rechecks capability, and records cancellation intent.

Do not grant `EXECUTE` on worker functions to `PUBLIC`, `anon`, or `authenticated`. Do not expose a SECURITY DEFINER routine that accepts arbitrary actor IDs or tenant IDs without independently proving the caller's membership and authority. All SECURITY DEFINER functions must have a fixed safe `search_path`, explicit owner, explicit EXECUTE revokes/grants, and fully qualified object references.

The worker must authenticate through a separate trusted server credential boundary. A service-role JWT bypasses RLS; therefore RLS is not a worker authorization control. The database must constrain worker operations by function grants, function logic, lease ownership, and narrowly scoped table ACLs.

## 5. RLS, grants, and ownership contract

Recommended posture, subject to live catalog verification:
- Put operation and event tables in `private` schema; revoke schema usage from `PUBLIC` and `anon`.
- Do not grant direct table INSERT/UPDATE/DELETE to browser roles.
- Authenticated users access operations only through tenant-scoped public RPCs that derive `auth.uid()` and check active owner/admin membership.
- Event history is read-only through a narrowly scoped tenant-manager RPC or view; do not grant direct event mutation.
- Worker receives EXECUTE only on the worker functions. Avoid broad direct table grants to `service_role`.
- If Supabase service-role function invocation cannot be separated from other server paths, document that trust limitation and add explicit function-level authorization plus audit attribution; do not pretend RLS applies.
- Function owner should be a controlled database owner role; revoke default PUBLIC EXECUTE on every function.
- No sequence grants should be needed when UUIDs are generated in trusted DB functions; verify actual UUID generator permissions.
- No direct access to normalized email or fingerprint for general tenant managers; expose masked/minimal status data.

## 6. Auth identity and membership consistency

- Auth Admin create/invite is external. Persist `identity_pending` intent before calling Auth.
- Store provider user ID only after verified reconciliation. Provider metadata may carry a random operation correlation ID, never a secret or authorization claim.
- On ambiguous provider timeout, move to `needs_review`; reconcile using provider identity lookup before retrying.
- Do not set `email_confirm=true` based on a request field.
- Membership and account-link changes must occur through a trusted transactional database function that verifies the operation, tenant, member, provider user, and active state.
- Reuse the unique `(tenant_id,user_id)` membership row. A pre-existing `left` or `suspended` row requires explicit approved reactivation transition and event; provisioning must not silently insert a duplicate or auto-reactivate.
- Insert the account link idempotently under its actual unique constraint; confirm that the live relation has a composite tenant/member/user integrity constraint before relying on it.
- The operation can become `completed` only after identity verification, membership policy, and account link all reconcile.

## 7. PII, retention, and erasure

- Store normalized email only in the restricted operation relation and only as long as required for provisioning/reconciliation.
- HMAC fingerprint key is external to PostgreSQL; rotate via versioned key strategy. Plain unsalted SHA-256 of email is not acceptable because email space is guessable.
- Audit metadata is allowlisted. Never serialize arbitrary request bodies or provider payloads.
- Define retention for completed/failed operation details and a separate minimal immutable audit retention policy.
- Account erasure must be a separate approved workflow. It must consider all tenant memberships, account links, active ownership, operation references, and legal retention. No FK cascade may silently delete operation/event evidence.
- If personal data must be erased, use a documented pseudonymization/redaction strategy that preserves non-identifying audit facts; legal/privacy approval is required.

## 8. Concurrency and idempotency

- Operation creation relies on unique tenant/actor/idempotency-key scope; duplicate insert returns the existing operation.
- Worker claims use row locks and bounded leases; expired leases can be reclaimed after reconciliation.
- All membership lifecycle writes use the shared tenant lock from the membership lifecycle design; provisioning may add an ordinary member but must still follow the same membership/event transaction contract.
- Membership creation and event insertion are one DB transaction.
- Account-link creation and the corresponding event/state transition are one DB transaction.
- Use provider-side idempotency if supported; otherwise reconcile by operation correlation before any repeated create/invite.
- Never assume PostgreSQL transactionality extends to Supabase Auth.

## 9. Required acceptance tests before implementation approval

### Schema and privilege
1. Cross-tenant member/operation/event references fail.
2. Authenticated user cannot directly INSERT/UPDATE/DELETE/TRUNCATE operations or events.
3. Anonymous and PUBLIC roles cannot read PII or invoke private worker functions.
4. Tenant manager sees only own tenant operations and masked status.
5. Worker cannot access unrelated private tables or mutate immutable events.
6. Function default PUBLIC EXECUTE is revoked; exact grants match contract.

### Atomicity and lifecycle
7. State transition and event append commit or roll back together.
8. Illegal transition and stale expected state/version are rejected.
9. Duplicate idempotency key returns same operation and does not duplicate events.
10. Membership insert/reactivation and membership lifecycle event are atomic.
11. Account link and corresponding event/state transition are atomic.
12. Last active owner invariant and tenant lock remain correct under concurrent operations.

### Auth and worker recovery
13. Forged `email_ownership_confirmed` has no effect.
14. Provider timeout after successful create enters reconciliation and does not create a duplicate identity.
15. Worker crash before/after each external side effect is recoverable.
16. Expired worker lease is reclaimed without duplicate side effects.
17. Auth hard-delete does not cascade-delete operation or event history.
18. Cancellation at each stage preserves audit evidence and never grants unauthorized access.

### Privacy
19. Logs/events contain no password, OTP, token, invitation URL, raw provider response, or private member data.
20. Erasure workflow preserves only approved non-identifying audit evidence.

## 10. Preconditions before writing a migration

1. Finish the full writer inventory, including indirect Supabase clients, all migrations, scripts, CI, edge functions, jobs, and operational runbooks.
2. Obtain a fresh read-only snapshot of live columns, constraints, indexes, RLS, policies, grants, function owners/definitions, and migration ledger.
3. Resolve the live/source discrepancy for migration `20261119120000`; do not replay it wholesale.
4. Confirm the actual `sports_member_accounts` unique/composite constraints and all FK delete actions.
5. Approve email invitation/verification behavior and existing-account linking.
6. Approve PII retention, HMAC key custody/rotation, and erasure policy.
7. Review exact RPC signatures, SECURITY DEFINER ownership/search_path, and role grants.
8. Implement only in isolated branch and test full migration replay plus failure injection.
9. Require explicit approval before any live migration or cutover.

## 11. Explicit non-actions

No migration file was created. No live DDL/DML/ACL/RLS changes, Auth operations, tests, merge, or deployment occurred. This is a contract for subsequent implementation review, not evidence that the relations or functions exist.
