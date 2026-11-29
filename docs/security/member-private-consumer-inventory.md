# Member-private consumer inventory and cutover gaps

**Scope:** repository-only review of branch `security/parallel-hardening-prep-20261126` at the time this document was prepared. This is not proof about deployed clients, external integrations, SQL consoles, or other repositories.

## Reviewed application paths

| Path | Observed behavior | Assessment |
|---|---|---|
| `app/api/sports/members/[memberId]/private/route.ts` | GET/PUT uses only `get_sports_member_private_envelope` and `upsert_sports_member_private_envelope`; Node.js encrypts/decrypts; owner/admin gate; no-store response | Aligned with encrypted API boundary |
| `app/api/sports/members/route.ts` | GET selects directory fields only; POST rejects `phone` and `birth_date` | No private-field write path here |
| `app/api/sports/member-self-service/route.ts` | Reads member directory, renewal requests, results and event metadata; no private envelope access | No direct private-field consumer found |
| `app/api/sports/member-accounts/route.ts` | Admin client reads member IDs/names and account links; no private columns | Narrow directory use |
| `app/api/sports/member-accounts/provision/route.ts` | Admin client reads `id,full_name` only | Narrow directory use |
| Volleyball roster API | Reads member ID/name/sport/status for roster display | No private-field read found |

No direct application API query to `public.sports_member_private` or `private.sports_member_private` was found in the reviewed routes.

## Confirmed cutover gaps

### 1. Plaintext remains in specialist profiles

Migration `20261122170424_sports_sensitive_fields_phase1_copy.sql` adds `phone` and `birth_date` to `public.sports_athlete_profiles` and copies those values from `sports_members`.

Migration `20261122121039_specialist_information_banks.sql` grants authenticated SELECT/INSERT/UPDATE on the specialist profile tables. Its athlete-profile RLS policy restricts rows to active owner/admin users in the same tenant, but the sensitive columns remain plaintext and directly queryable by those authorized users.

The current encrypted-envelope API does not read or write these profile columns. Migration `20261128195000_specialist_private_column_acl_hardening.sql` now revokes direct client-role access to athlete-profile `phone`, `birth_date`, and `membership_number`, while retaining only the non-private profile-column contract for authenticated owner/admin users under RLS. The plaintext columns remain stored and are not yet encrypted/backfilled; therefore this is an access restriction, not a completed storage cutover.

### 2. Specialist audit snapshots may duplicate plaintext

The original `public.sports_specialist_profile_audit()` trigger serializes the complete profile row with `to_jsonb(NEW)` and `to_jsonb(OLD)`. Because the athlete profile later gained `phone` and `birth_date`, future and possibly existing history snapshots may contain those values in `sports_specialist_profile_history.old_data/new_data`.

A follow-up migration now redacts these keys from new audit snapshots and retains only boolean markers. It does not rewrite historical audit rows. Migration `20261128195000_specialist_private_column_acl_hardening.sql` now revokes direct table/column access to the specialist history table for client roles until a separately approved historical cleanup and redacted read path exist. Historical-row cleanup remains a separate reviewed retention/redaction operation.

### 3. Legacy specialist creation RPC is incompatible with the new column ACL

The database function `public.create_sports_specialist(uuid,text,text,text,text,jsonb)` is SECURITY INVOKER, accepts `p_phone`, and inserts into `sports_members.phone`. The tenant-security migration revoked authenticated INSERT on that private column and restored INSERT only for non-private directory columns. Consequently, the function's current insert contract is incompatible with the column ACL and is expected to fail for authenticated callers.

No call to this RPC was found in the reviewed API routes and portal pages. Do not restore the old plaintext grant to make it work. The new atomic encrypted specialist-creation RPC and server route described below replace this contract; the legacy function's EXECUTE privilege is revoked by the new migration.

### 4. Public inquiry contact details are a separate PII domain

Public inquiry flows store applicant and guardian contact phone fields in their own inquiry tables and APIs. They are not member-private sidecar consumers, but they remain personal data requiring a separate access, retention, and audit review.

## Required future acceptance gates

- Remove or migrate plaintext `sports_athlete_profiles.phone/birth_date` through a separately reviewed, reversible rehearsal.
- Ensure specialist audit snapshots contain no `phone` or `birth_date` keys; assess historical rows separately.
- Replace or retire the incompatible `create_sports_specialist` plaintext-phone contract without restoring direct authenticated column grants.
- Inventory external clients, scheduled jobs, scripts, admin dashboards, and deployed frontend versions before legacy table/column cutover.
- Run `tests/member-private-specialist-column-acl-assertions.sql` to verify direct private-column and potentially unredacted history access is denied.
- Run full PostgreSQL 17 migration replay and negative role/tenant tests before merge or production operations.

## Execution boundary

This inventory and its test/migration additions are repository changes only. No live SQL, ACL mutation, data backfill, historical cleanup, merge, or deployment was performed. PostgreSQL execution remains pending.

## New atomic specialist-creation path (repository implementation)

The following implementation was added to this branch:

- `app/api/sports/specialists/route.ts` exposes a server-only POST route for athlete, coach, and referee creation. It resolves the active tenant from the authenticated session, permits only owner/admin, rejects unknown input keys, validates the profile and private payload, and returns no-store responses.
- The route generates the member UUID before encryption. The Node.js AES-256-GCM helper binds the ciphertext to both tenant ID and this exact member ID as associated data. Missing key configuration fails closed before any database write.
- `public.create_sports_specialist_encrypted(...)` accepts the pre-generated member UUID, non-private directory/profile fields, and ciphertext envelope only. It accepts no plaintext phone or birth-date argument. It verifies `auth.uid()`, active owner/admin membership, specialist kind, allowed profile keys, and envelope dimensions.
- The RPC inserts the member row, specialist profile, and encrypted private sidecar in one PostgreSQL transaction. A failure at any step rolls back all three writes. The athlete profile's legacy `phone` and `birth_date` columns are not written and remain NULL for newly created records.
- The RPC revokes EXECUTE on the legacy plaintext-phone `create_sports_specialist` function for PUBLIC, anon, authenticated, and service_role. No plaintext column grants are restored.
- `tests/member-private-specialist-create-integration.sql` covers successful atomic creation, NULL legacy athlete private columns, envelope persistence, coach denial, cross-tenant denial, and legacy RPC execute revocation. The test uses transaction rollback.

## Remaining work and verification limits

- The new route creates specialist records atomically; editing existing specialist profile fields remains a separate follow-up.
- Historical plaintext already copied into `sports_athlete_profiles` and old audit snapshots is not migrated or deleted by this change.
- The SQL integration and ACL assertion tests have been added but have **not** been executed against PostgreSQL 17. GitHub Actions currently has the previously documented runner-allocation failure, and no local PostgreSQL server is available in this work session.
- No Supabase live SQL, data backfill, merge, or deployment was performed. The new RPC is not active in the live database until a separately approved migration is applied.

### Atomic specialist profile update

- `app/api/sports/specialists/[memberId]/route.ts` now exposes PUT for an existing athlete, coach, or referee profile. It validates the member UUID, active tenant context, owner/admin role, profile allowlist, and private payload.
- The route encrypts phone and birth date in Node.js with AES-256-GCM and AAD bound to the exact tenant/member IDs. It sends only the encrypted envelope to PostgreSQL.
- `public.update_sports_specialist_encrypted(...)` updates the directory row, the matching tenant-scoped specialist profile, and the encrypted sidecar in one transaction. It rejects a missing member/profile and rolls back all changes on any error.
- The sidecar upsert uses its composite primary key `(member_id, tenant_id)`; no plaintext phone/birth-date fields are updated. Existing audit triggers retain redaction behavior.
- The specialist integration SQL test now covers creation followed by update, directory/profile field changes, encrypted envelope replacement, and continued NULL values in legacy athlete private columns. The workflow step runs this combined test after migration replay.
- This remains repository implementation only. The SQL test and migration have not yet been executed on PostgreSQL 17; no live database mutation, merge, or deploy occurred.


### Specialist private-column access restriction

- Migration `20261128195000_specialist_private_column_acl_hardening.sql` clears table- and column-level grants on `sports_athlete_profiles`, then restores only the non-private athlete profile columns needed for tenant-scoped owner/admin operations. Direct access to legacy `phone`, `birth_date`, and `membership_number` is denied to anon, authenticated, and service_role.
- The same migration revokes direct client-role access to `sports_specialist_profile_history`, because historical snapshots may still contain plaintext values. It does not delete or rewrite any history row.
- `tests/member-private-specialist-column-acl-assertions.sql` checks these ACL boundaries and the retained safe metadata contract. The migration replay workflow now invokes this test after specialist creation integration.
- This is a repository-only ACL proposal. It has not run against PostgreSQL 17 or the live Supabase project. The legacy plaintext values remain stored pending a separately reviewed encrypted cutover and historical retention decision.
