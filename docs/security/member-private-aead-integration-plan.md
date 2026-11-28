# Encrypted member-private storage: application integration gate

Status: design-only; no application cutover, database migration, backfill, or live ACL change is authorized by this document.

## Verified repository facts

- `lib/security/member-private-crypto.ts` implements AES-256-GCM using server-only environment keys, a fresh 12-byte nonce, a 16-byte authentication tag, a key version, and AAD bound to tenant and member identifiers.
- The encrypted sidecar migration defines `private.sports_member_private` with bytea columns `encrypted_payload`, `nonce`, and `auth_tag`, plus `key_version` and `encryption_algorithm`.
- The current `/api/sports/members` endpoint explicitly rejects `phone` and `birth_date`; it must remain a non-sensitive directory endpoint.
- `resolveTenant` authenticates the caller and resolves one active tenant membership.
- The sidecar table grants data access to `service_role`, not directly to `authenticated`.
- The sidecar audit trigger records `auth.uid()` as `changed_by`. A request made with the service-role JWT does not reliably represent the authenticated manager as `auth.uid()`; using the existing admin client directly would risk losing actor attribution.

## Required integration design

1. Keep private fields out of the general member list, member create response, public site, and member self-service response until a separately approved access policy exists.
2. Add a dedicated server route only after the database RPC contract below is implemented and tested. Require an authenticated tenant owner/admin and verify the target member belongs to the resolved tenant on every operation.
3. Prefer an authenticated, narrowly scoped SECURITY DEFINER RPC over direct service-role table access. The RPC must:
   - derive the caller from `auth.uid()`, never accept a caller/user id supplied by the request;
   - verify active tenant membership and owner/admin role for the supplied tenant;
   - verify the member belongs to that same tenant;
   - accept only ciphertext, nonce, tag, key version, and algorithm from the application;
   - write only to `private.sports_member_private`;
   - preserve actor attribution for the audit trigger;
   - use a fixed safe `search_path`, have a controlled owner, and revoke execute from `public` and `anon`;
   - grant execute only to `authenticated`.
4. Keep encryption and decryption in the Node.js server runtime. Never send keys to the browser or persist them in PostgreSQL, migration files, logs, or repository configuration.
5. Convert the base64 envelope fields to PostgreSQL bytea using one explicitly tested serialization convention. Do not assume that a base64 string is accepted as a bytea value by the Supabase client.
6. On read, fetch the envelope only after tenant authorization, decode the bytea representation strictly, then authenticate/decrypt with the same tenant/member AAD. Fail closed on missing keys, unknown versions, malformed encoding, or authentication failure.
7. Return `Cache-Control: private, no-store`; never log plaintext, ciphertext, keys, nonce, or authentication tags.
8. Keep legacy plaintext sources untouched until a separately reviewed resumable backfill proves every non-null source value can be decrypted from the sidecar and a rollback/restore rehearsal passes.

## Required tests before route cutover

- Owner/admin access allowed only within the active tenant.
- Referee, coach, staff, and member roles denied unless a later explicit policy changes this.
- Cross-tenant member IDs rejected even when the caller is a valid owner/admin in another tenant.
- The authenticated actor is recorded in member history for create/update operations.
- Ciphertext, nonce, tag, and key material never appear in API responses except that ciphertext must never be exposed at all.
- Round-trip encryption/decryption and tamper detection at the route/storage boundary.
- Missing sidecar table or missing key configuration fails closed without falling back to plaintext.
- No changes to the existing public member-directory response contract.

## Explicit non-goals

This design does not authorize live SQL, migration-ledger writes, data backfill, plaintext deletion, ACL changes, production deployment, or PR merge.
