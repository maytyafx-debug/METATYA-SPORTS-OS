# Encrypted member-private storage — approval package

Date: 2026-11-26  
Target: `private.sports_member_private`  
Environment: proposal only; **not applied to Production**

## Verified live facts

- Neither `public.sports_member_private` nor `private.sports_member_private` exists in the live database.
- `public.sports_members` currently has `phone text` and `birth_date date` columns. The table has six rows, but this report does not read or disclose personal values.
- The restored historical migration `20261119120000_sports_tenant_security_alignment.sql` creates a **public plaintext** `public.sports_member_private(phone,birth_date)` table and copies values into it. It must not be replayed as a standalone Production fix without a forward reconciliation that neutralizes this legacy design.
- The public members API currently rejects client-supplied `phone` and `birth_date`, and its read query selects only non-private columns.

## Encryption design

Use application-layer authenticated encryption (AEAD), with a key held only in a server-side secret manager/environment secret. Never store encryption keys in PostgreSQL, migrations, GitHub, browser bundles, logs, or user metadata.

Recommended envelope:
- Algorithm: AES-256-GCM (or an approved equivalent already supported by the application crypto stack).
- Fresh 96-bit nonce per encryption operation.
- Authentication tag retained with the ciphertext (or in a dedicated 16-byte column).
- Key version recorded for controlled rotation.
- Associated authenticated data binds `tenant_id`, `member_id`, and the payload purpose, preventing ciphertext substitution across tenants or fields.
- Key rotation must support decrypt-old/encrypt-new and an explicit version retirement process.

## Candidate private schema (review-only; no SQL execution)

```sql
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

CREATE TABLE private.sports_member_private (
  member_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  encrypted_payload bytea NOT NULL,
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  auth_tag bytea NOT NULL CHECK (octet_length(auth_tag) = 16),
  key_version smallint NOT NULL CHECK (key_version > 0),
  encryption_algorithm text NOT NULL DEFAULT 'AES-256-GCM'
    CHECK (encryption_algorithm = 'AES-256-GCM'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, tenant_id),
  FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE CASCADE
);

ALTER TABLE private.sports_member_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sports_member_private FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.sports_member_private
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE private.sports_member_private TO service_role;
```

This is a server-only storage contract. The service-role key must remain server-side. The app must authenticate the user and verify tenant role before using the privileged server client; never rely on service_role RLS bypass as user authorization.

## Migration/backfill safety

- Do not copy existing plaintext values in SQL into the encrypted table: PostgreSQL does not possess the application encryption key.
- First implement and test the server-side encrypt/decrypt module and secret configuration.
- Then backfill each existing member through a controlled server-side job using a dry-run mode, per-row verification, resumable checkpoints, and no plaintext logs.
- Verify every source non-null private value has a matching decryptable encrypted payload before removing or nulling legacy plaintext.
- Only after successful reconciliation and explicit approval should a separate migration remove legacy plaintext columns/table data.
- If the historical migration is replayed on an empty database, its legacy public plaintext table must be explicitly neutralized by the subsequent forward-only migration and tested as part of replay.

## Required tests

- Valid ciphertext decrypts only with the correct key version and AAD.
- Wrong tenant/member AAD, altered ciphertext, altered tag, or wrong key fails closed.
- No plaintext appears in API responses, logs, audit JSON, database history, or client bundles.
- anon/authenticated cannot resolve schema or access table.
- Cross-tenant access is denied by the server authorization layer.
- Key rotation and rollback are tested using disposable data.
- Backfill is idempotent and reports counts only, never personal values.

No keys, plaintext copies, DDL, or data changes are included in this package.