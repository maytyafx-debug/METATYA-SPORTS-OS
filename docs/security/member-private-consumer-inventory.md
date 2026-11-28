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

The current encrypted-envelope API does not read or write these profile columns. Therefore, closing only `public.sports_member_private` and the original `sports_members` columns would not complete private-data cutover. Future acceptance must also cover `sports_athlete_profiles.phone` and `sports_athlete_profiles.birth_date`.

### 2. Specialist audit snapshots may duplicate plaintext

The original `public.sports_specialist_profile_audit()` trigger serializes the complete profile row with `to_jsonb(NEW)` and `to_jsonb(OLD)`. Because the athlete profile later gained `phone` and `birth_date`, future and possibly existing history snapshots may contain those values in `sports_specialist_profile_history.old_data/new_data`.

A follow-up migration now redacts these keys from new audit snapshots and retains only boolean markers. It does not rewrite historical audit rows. Historical-row cleanup requires a separate reviewed retention/redaction plan.

### 3. Legacy specialist creation RPC is incompatible with the new column ACL

The database function `public.create_sports_specialist(uuid,text,text,text,text,jsonb)` is SECURITY INVOKER, accepts `p_phone`, and inserts into `sports_members.phone`. The tenant-security migration revoked authenticated INSERT on that private column and restored INSERT only for non-private directory columns. Consequently, the function's current insert contract is incompatible with the column ACL and is expected to fail for authenticated callers.

No call to this RPC was found in the reviewed API routes and portal pages. Do not restore the old plaintext grant to make it work. A future server-side creation flow must create the non-private member/profile first and send the phone through the encrypted private API, or redesign the RPC contract without accepting plaintext.

### 4. Public inquiry contact details are a separate PII domain

Public inquiry flows store applicant and guardian contact phone fields in their own inquiry tables and APIs. They are not member-private sidecar consumers, but they remain personal data requiring a separate access, retention, and audit review.

## Required future acceptance gates

- Remove or migrate plaintext `sports_athlete_profiles.phone/birth_date` through a separately reviewed, reversible rehearsal.
- Ensure specialist audit snapshots contain no `phone` or `birth_date` keys; assess historical rows separately.
- Replace or retire the incompatible `create_sports_specialist` plaintext-phone contract without restoring direct authenticated column grants.
- Inventory external clients, scheduled jobs, scripts, admin dashboards, and deployed frontend versions before legacy table/column cutover.
- Extend the post-cutover ACL acceptance test to cover specialist-profile columns and specialist-history JSON.
- Run full PostgreSQL 17 migration replay and negative role/tenant tests before merge or production operations.

## Execution boundary

This inventory and its test/migration additions are repository changes only. No live SQL, ACL mutation, data backfill, historical cleanup, merge, or deployment was performed. PostgreSQL execution remains pending.
