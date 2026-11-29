# Secure member-account provisioning saga — design contract

Status: application invitation route exists; durable database saga is not implemented. This document is a forward-looking design contract, not an executable migration.
Branch: `security/parallel-hardening-prep-20261126`
Date: 2026-11-29

## 1. Evidence and current behavior

The current handler `POST /api/sports/member-accounts/provision`:
1. resolves an authenticated tenant and requires the membership-management capability;
2. validates the member UUID and normalized email; it does not accept a password or caller-asserted email ownership;
3. reads the member within the resolved tenant;
4. checks `sports_member_accounts` for an existing link before sending an invitation;
5. sends a Supabase Auth invitation using `inviteUserByEmail`, which leaves email acceptance/verification to the recipient;
6. reads or inserts a tenant membership in `invited` state;
7. checks for a conflicting user-to-member link and inserts `sports_member_accounts` when no link exists;
8. returns a review-required response for partial outcomes rather than deleting the invited identity.

The route does not yet persist a durable operation or append-only saga events. Auth invitation, membership creation, and account-link creation are not one database transaction. The current implementation therefore prevents a repeat invitation for an already-linked member, but it does not yet guarantee idempotent recovery after an ambiguous provider response or a process crash. A successful invitation is not equivalent to an accepted invitation, verified identity, active membership, or completed account link.

The schema baseline has unique `(tenant_id,user_id)` membership and `ON DELETE CASCADE` from membership to Auth user. A hard delete can therefore erase membership state. The account-link relation is written server-side per migration `20261124141100`.

## 2. Goals and invariants

- One client request must represent one durable provisioning operation.
- Retries with the same idempotency key must return or resume the same operation, not create another Auth user.
- The authenticated actor and tenant are derived server-side; never trusted from request body or metadata.
- The member must belong to the resolved tenant at every transition.
- Email ownership must be established by a real verification/invitation flow, not a boolean supplied by the requester.
- No password, OTP, access token, refresh token, or magic-link secret is persisted in the saga record, logs, or audit events.
- Every state transition and side effect has an audit record with actor, tenant, operation ID, timestamp, outcome, and safe error code.
- No ordinary failure compensation may hard-delete a user or erase membership history.
- The workflow is retryable, observable, and safe under concurrent requests.
- A partially completed operation never grants active member access before identity verification and all required links are consistent.

## 3. Proposed durable operation model

Add a dedicated provisioning operation relation in a forward migration after full schema/grant/RLS review. Suggested fields:

- `id` UUID primary key (operation ID)
- `tenant_id`, `member_id`, `requested_by`
- `normalized_email` (restricted; do not expose in broad audit views)
- `email_fingerprint` (keyed HMAC for deduplication; key held outside DB)
- `state` constrained to the state machine below
- `auth_user_id` nullable until identity is created
- `idempotency_key_hash` and unique scope `(tenant_id, requested_by, idempotency_key_hash)`
- `attempt_count`, `next_attempt_at`, `last_error_code`
- `created_at`, `updated_at`, `completed_at`
- immutable transition/event table keyed by operation ID

Do not store raw idempotency keys, passwords, verification tokens, or raw provider error text. Restrict operation reads to authorized tenant managers and a narrowly scoped worker. Keep PII out of general operational logs.

The exact table names, grants, indexes, retention, and RLS policy are migration design items and must be validated against the live schema before implementation.

## 4. State machine

`requested -> identity_pending -> identity_verified -> membership_pending -> membership_created -> link_pending -> completed`

Failure and operator states:
- `retry_wait`: transient provider/database failure; safe retry scheduled.
- `needs_review`: ambiguous side effect (for example, provider timeout after Auth creation); reconcile before retry.
- `cancel_requested`: manager requested cancellation; worker performs policy-safe cancellation.
- `cancelled`: no active access was granted; history remains.
- `failed_permanent`: validation/policy failure requiring a new request.

Do not use a generic `rollback` state that implies all external side effects can be atomically undone.

### Transition contract

| From | To | Required action / guard |
| --- | --- | --- |
| requested | identity_pending | Recheck actor capability, tenant active status, member tenant ownership; reserve idempotency key |
| identity_pending | identity_verified | Complete verified invite/OTP callback; verify provider user ID and normalized email |
| identity_verified | membership_pending | Recheck tenant and member state; acquire tenant-scoped membership/owner lock as applicable |
| membership_pending | membership_created | Upsert/reactivate only under explicit membership lifecycle policy; append event atomically |
| membership_created | link_pending | Confirm membership still active and belongs to same tenant |
| link_pending | completed | Insert account link idempotently; verify exact tenant/member/user tuple |
| any retryable state | retry_wait | Persist safe error code and retry schedule |
| ambiguous state | needs_review | Reconcile provider and database state before repeating side effect |
| pre-access state | cancel_requested/cancelled | Preserve operation events; do not hard-delete identity or membership history |

## 5. Execution pattern

### Request phase
1. Authenticate with `getUser()`; resolve exactly one tenant or require explicit tenant selection.
2. Check tenant-scoped `memberships:manage` capability.
3. Validate an idempotency key and request schema.
4. Normalize email and validate member/tenant relationship.
5. Create or retrieve the durable operation in a database transaction, enforcing unique idempotency scope.
6. Return `202 Accepted` with opaque operation ID and current state; do not return secrets.

### Identity phase
- Prefer provider-supported invitation or verification workflow that requires the recipient to prove control of the address.
- Do not set `email_confirm: true` based on a request boolean.
- Use a stable operation correlation marker in provider metadata only if it contains no secret and cannot authorize access.
- If provider response is ambiguous, query/reconcile by stable identity and operation metadata before retrying create.
- Do not automatically delete an Auth user on a timeout or later-stage failure.

### Membership and link phase
- Perform membership transition and append-only lifecycle event in the same database transaction/RPC.
- Reuse the unique `(tenant_id,user_id)` row; never create duplicate membership history rows.
- Keep membership non-active/invited until verification and account-link consistency conditions are met.
- Insert the account link with unique/idempotent semantics and verify the final tuple.
- Use a trusted server actor identity in audit events; if a service worker acts, record both initiating human actor and service execution identity.

### Reconciliation worker
- Process due operations with row-level claim/lease and bounded retries.
- Every external side effect must be preceded by a durable intent event and followed by a result event.
- Use provider lookup before repeating create/invite actions after uncertain outcomes.
- Quarantine operations with conflicting identity, tenant, member, or provider state.
- Provide a manager-visible status without exposing provider internals or PII beyond authorization.

## 6. Cancellation and cleanup policy

- Before any Auth identity is created: mark cancelled and retain operation history.
- After identity creation but before verification: revoke pending invitation/disable sign-in where supported; preserve the identity or route any erasure through a separate approved identity-erasure workflow.
- After membership creation: transition membership to `left`/ `suspended` according to an approved lifecycle policy and append an event; do not DELETE the row.
- After account link creation: unlink only through an explicit audited operation, retaining the operation and membership history.
- Auth hard-delete is not normal saga compensation. It requires a separate erasure approval, ownership checks across all tenants, retention review, and verified downstream effects.

## 7. Security and authorization controls

- Recheck tenant active state and manager capability at each privileged transition, not only at request entry.
- Every database operation carries tenant scope; composite FK/constraints should prevent cross-tenant member/account links.
- Service-role access must be limited to the exact columns and RPCs needed; no client-provided tenant ID can widen access.
- Verify the live state of the intended RLS/policies/triggers before relying on source migrations.
- The current role helper grants `memberships:manage` to both owner and admin. Keep that policy explicit; reserve owner-only actions (such as owner transfer and destructive lifecycle actions) for separate capabilities.
- Treat `email_ownership_confirmed` as untrusted and remove it from the authorization contract.
- Rate-limit creation/invitation attempts and prevent enumeration through uniform duplicate-account responses.
- Audit events must not contain passwords, OTPs, invite URLs, tokens, or full provider payloads.

## 8. Failure-injection acceptance matrix

1. Same idempotency key submitted concurrently: exactly one operation and at most one Auth identity.
2. Same key retried after response timeout: resumes/reports same operation.
3. Different keys for same tenant/member/email: deterministic conflict or explicit attach-existing workflow; no duplicate identity.
4. Invalid or unverified email: no active membership and no account link.
5. Auth provider timeout before/after creation: operation enters reconciliation; no blind duplicate create or delete.
6. Membership insert fails: operation remains recoverable; Auth identity is not hard-deleted.
7. Account-link insert fails: retry is safe; membership event remains and no duplicate link is created.
8. Worker crashes between every pair of steps: next worker reconciles from durable state.
9. Tenant is suspended between request and worker execution: no subsequent privileged transition.
10. Member moves/inactivates between request and execution: operation is stopped or routed to review.
11. Manager loses membership-management permission mid-flight: future privileged transitions are denied.
12. Cross-tenant member ID supplied: rejected before identity creation.
13. Caller forges `email_ownership_confirmed=true`: no effect; verification still required.
14. Duplicate email / existing Auth user: no automatic deletion or password reset; route to explicit account-link verification.
15. Cancellation after each state: no access leak, no untracked hard delete, and audit history retained.
16. Audit event insert failure: the associated DB state transition fails atomically.
17. Provider callback replay: idempotent and signature/state validated.
18. Rate-limit and enumeration tests: no sensitive account existence disclosure.

## 9. Rollout gates

1. Complete repository-wide writer inventory, including indirect builders, edge functions, scripts, CI, and operational runbooks.
2. Confirm live table definitions, unique constraints, FK behavior, RLS, grants, triggers, and migration provenance.
3. Approve email verification/invitation UX and policy for existing Auth accounts.
4. Design and review operation/event schema, worker trust boundary, secrets handling, retention, and service-role ACLs.
5. Implement in an isolated branch with migration replay and failure-injection tests.
6. Shadow/reconcile existing in-flight accounts before cutover.
7. Cut over only with explicit approval; no destructive cleanup as part of rollout.
8. Monitor stuck operations, retries, duplicate conflicts, and reconciliation queue.

## 10. Explicit non-actions

This document does not implement the saga, create migrations, change Auth settings, alter live data/ACL/RLS, run tests, merge, or deploy.
