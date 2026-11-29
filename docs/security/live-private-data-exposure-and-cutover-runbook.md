# Live private-data exposure and encrypted cutover runbook

**Audit date:** 2026-11-29  
**Scope:** read-only inspection of the connected Supabase production project and repository branch `security/parallel-hardening-prep-20261126`. No private values were selected or returned. No live SQL, ACL, data, secret, merge, or deployment change was made.

## 1. Verified live findings

Counts below are aggregate-only. They identify records with private fields but do not expose field values.

| Relation | Observed state |
|---|---:|
| `public.sports_specialist_profile_history` | 6 rows total; 2 rows contain all three keys (`phone`, `birth_date`, `membership_number`) in both `old_data` and `new_data` snapshots |
| `public.sports_athlete_profiles` | 3 rows total; 2 rows have a non-NULL `phone` |
| `public.sports_member_history` | 0 rows total |
| `public.sports_member_private` (legacy relation) | 0 rows total; legacy columns include plaintext `birth_date` and encrypted phone/national-ID bytea fields |

### Current live privilege/RLS state

- `sports_specialist_profile_history` has RLS enabled, but not FORCE RLS. Its authenticated SELECT policy is tenant-scoped to active owner/admin memberships. The authenticated role currently has table SELECT, so those tenant admins can read historical snapshots that still contain the private JSON keys.
- `sports_athlete_profiles` has RLS enabled, but not FORCE RLS. Its authenticated policy is tenant-scoped to active owner/admin memberships. Authenticated currently has SELECT on `membership_number`; direct SELECT on `phone` and `birth_date` is currently denied.
- `service_role` currently has direct SELECT on the specialist history table and the athlete private columns. Treat service-role credentials as highly privileged; never expose them to browsers or public clients.
- `anon` has no direct SELECT on the checked history table or private athlete columns.
- The current live migration ledger has not yet applied the seven encrypted-sidecar / specialist-hardening migrations listed below.

## 2. Repository protections already prepared (not live)

The active branch contains these forward migrations:

1. `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql`
2. `20261128133000_member_private_authenticated_write_rpc.sql`
3. `20261128150000_member_private_service_role_minimal_acl.sql`
4. `20261128170000_specialist_profile_audit_private_redaction.sql`
5. `20261128183000_create_specialist_encrypted_atomic_rpc.sql`
6. `20261128190000_update_specialist_encrypted_atomic_rpc.sql`
7. `20261128195000_specialist_private_column_acl_hardening.sql`

The final ACL migration removes direct client/service-role access to specialist history and private athlete columns while restoring only the documented non-private athlete-profile columns to authenticated. The redaction trigger prevents future specialist history snapshots from recording private keys. These migrations do **not** backfill legacy plaintext, rewrite old history rows, or prove runtime compatibility.

## 3. Required containment and cutover sequence

Do not apply the migration chain to production until all gates below are satisfied.

### Gate A — Preserve and rehearse recovery

- Take and identify a fresh recoverable backup/snapshot using the platform-supported process.
- Verify that the snapshot includes the affected profile and history relations.
- Rehearse restoration into an isolated PostgreSQL 17 environment and record the recovered migration ledger.
- Confirm an operator can restore the pre-change state without overwriting the live project.

### Gate B — Close direct access before historical cleanup

- Review the full dependency chain and replay all seven migrations on an isolated PostgreSQL 17 database.
- Run the member-history, member-private RPC, specialist create/update, specialist column ACL, and general tenant-isolation assertions.
- Apply the direct-access restrictions only after replay passes and the approved backup is verified.
- Re-query effective privileges for anon, authenticated, and service_role after application; verify that specialist history is not directly readable and no private athlete columns are directly readable.

### Gate C — Redact historical specialist snapshots

- Preserve a restricted, access-controlled pre-redaction snapshot under the approved retention policy.
- Inventory affected rows by tenant and row identifier only; do not print or export private values into logs.
- In a separately reviewed, idempotent data migration, remove only the private JSON keys from `old_data` and `new_data`; retain non-private audit fields and add boolean metadata flags indicating that private fields were redacted.
- A gated, idempotent SQL proposal is now staged at `supabase/proposals/specialist_history_private_snapshot_redaction_v1.sql`. It refuses to run while authenticated or service_role still has direct SELECT, preserves non-private JSON keys, and verifies that no private keys remain. It is a proposal only and has not been executed.
- Record the number of affected rows and the migration/audit identifier, not the removed values.
- Re-run a zero-private-key assertion and verify the history read policy before considering any redacted history-read path.

### Gate D — Migrate remaining plaintext profile values

- Map existing athlete-profile phone values to their exact member and tenant records using stable IDs; reject ambiguous or orphaned mappings.
- Confirm the active AES-256-GCM key version and key material are configured only in the server runtime secret store, with the required functions/production scope. Do not put keys in Git, SQL, logs, client bundles, or this document.
- Use an idempotent server-side backfill/re-encryption process that binds AAD to the exact tenant and member IDs, writes the encrypted sidecar, validates decryption, and records key version and per-batch counts.
- Keep legacy columns until all rows pass verification and a separately approved retention decision is made. Do not silently delete source data.
- Test key rotation, missing-key fail-closed behavior, corrupted ciphertext, tenant/member AAD mismatch, and retry behavior.

### Gate E — Runtime acceptance and release

- Execute authenticated owner/admin positive tests and coach/member/anonymous/cross-tenant negative tests for reads and writes.
- Verify member creation and specialist create/update are atomic and that audit snapshots contain no private values.
- Verify API responses use `private, no-store`, never return ciphertext to browser code, and do not log private payloads.
- Run the complete PostgreSQL 17 migration replay and application CI with real executed steps and retained logs/artifacts.
- Confirm Netlify production secrets are configured successfully before enabling any encrypted API route. A failed secret write is not a configured secret.
- Only after all evidence is reviewed should merge and production deployment be considered separately.

## 4. Rollback rules

- Do not roll back by restoring an old schema over newer live data.
- For an application-only failure, disable the affected route through a controlled release rollback while preserving the encrypted sidecar.
- For a schema/data failure, stop writes, preserve logs and snapshots, and use the rehearsed point-in-time recovery procedure with explicit operator approval.
- Never discard ciphertext or old plaintext source columns until row counts, decryption checks, retention requirements, and restore rehearsal all pass.

## 5. Current blockers

- The branch's GitHub Actions jobs have previously failed before any steps ran; no valid PostgreSQL 17 replay result exists yet.
- Production encryption secrets were not configured: the Netlify primary-site write attempt returned HTTP 403. No variable was changed.
- Historical specialist snapshots still contain private JSON keys; the branch redaction migration protects future snapshots but does not clean old rows.
- Existing athlete-profile phone values remain in legacy columns; the branch ACL migration restricts direct access but does not encrypt/backfill those values.
- No production migration, ACL mutation, backfill, history redaction, merge, or deploy has been performed.

## 6. Acceptance evidence to attach

- Backup identifier, restore rehearsal report, and recovered migration ledger.
- PostgreSQL 17 replay logs and all SQL assertion results.
- Before/after aggregate counts for private-key history snapshots and legacy plaintext profile columns.
- Effective grants and RLS policy results for anon/authenticated/service_role.
- Key version/configuration evidence that does not reveal key material.
- Application CI, encryption unit tests, and cross-tenant runtime test results.
- Production deploy ID and post-deploy health evidence, only after separately authorized release.
