# Encrypted member-private storage: application integration gate

Status: application/API integration implemented on PR #37 branch. The SQL migration and integration tests remain unexecuted because the current GitHub Actions jobs are failing before Runner allocation. No production migration, backfill, or cutover has occurred.

## Implemented in the current branch

- `lib/security/member-private-crypto.ts` uses AES-256-GCM, a fresh 12-byte nonce, a 16-byte authentication tag, versioned server-only keys, and AAD bound to tenant and member identifiers.
- `lib/security/member-private-validation.ts` strictly validates the private payload, rejects unknown fields and impossible dates, and normalizes phone values.
- `app/api/sports/members/[memberId]/private/route.ts` provides authenticated GET/PUT operations. It resolves the active tenant, permits only owner/admin, validates the member UUID, encrypts before write, decrypts only in the Node.js server runtime, and sets `Cache-Control: private, no-store`.
- The PostgREST-facing RPCs live in the default-exposed `public` schema while the envelope table remains in the non-public `private` schema. Both functions are SECURITY DEFINER, postgres-owned, use `search_path=pg_catalog`, derive actor identity from `auth.uid()`, enforce active owner/admin membership and same-tenant member ownership, and grant EXECUTE only to `authenticated`.
- The route serializes PostgreSQL bytea as canonical hex input (`\\x...`) and strictly parses the same hex representation on read. No service-role client is used for these operations, preserving the authenticated actor in audit history.
- `tests/member-private-validation.test.ts` adds payload-validation coverage. The crypto test now resets the active key version in its final case so key-rotation state cannot leak between tests.
- `.env.example` documents `SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION` and `SPORTS_MEMBER_PRIVATE_KEY_V1`; the actual key must be configured only as a server runtime secret.

## Security boundaries retained

1. The general `/api/sports/members` endpoint continues to reject `phone` and `birth_date`.
2. Private values are never added to member directory/public responses or browser-side key material.
3. The RPC checks both the caller's active tenant role and the target member's tenant.
4. The audit trigger records metadata only; ciphertext, nonce, and tag are not copied into history JSON.
5. Legacy private storage is not modified or backfilled by this change.

## Verification status

- Local Node.js 22 isolated run of the crypto, payload-validation, and PostgreSQL bytea serialization tests: **11 passed, 0 failed**. The envelope was encrypted, converted to PostgreSQL hex bytea form, converted back, and successfully authenticated/decrypted.
- SQL integration assertions cover authorized write/read, actor attribution, cross-tenant read/write denial, member/tenant substitution, malformed nonce rejection, and metadata-only audit. They have **not** been executed against PostgreSQL yet.
- The latest CI and migration-replay jobs again completed with failure before Runner allocation; job payloads contain no steps and no downloadable logs. This does not establish a source-code failure.
- The Netlify site currently has no member-private key variables. An attempt to add the runtime secret through the connected Netlify account was rejected with HTTP 403; no environment variable was changed.

## Required before release

1. Configure a fresh 32-byte random key as the secret `SPORTS_MEMBER_PRIVATE_KEY_V1` in the site's server runtime scope, and set `SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION=1`. Never place the key in Git, browser variables, SQL, or logs.
2. Restore GitHub Actions Runner availability and obtain green CI plus migration-replay runs.
3. Execute the migration and SQL integration suite only in a disposable PostgreSQL 17 database restored from a verified backup; inspect all results and catalog ACLs.
4. Complete a separate backup/restore drill and review the live schema/ledger differences.
5. Obtain separate explicit approval before any live migration, merge, or production deployment.

This document does not authorize production DDL/DML, migration-ledger changes, plaintext backfill, PR merge, or deployment.
