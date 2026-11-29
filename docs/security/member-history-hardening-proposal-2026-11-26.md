# Member history ACL hardening — approval package

Date: 2026-11-26  
Target: `public.sports_member_history`  
Environment: proposal only; **not applied to Production**

## Verified live facts

- The relation exists and contains zero rows at the latest read-only inspection.
- RLS is enabled; FORCE RLS is currently disabled.
- Current policies include tenant-admin SELECT and INSERT.
- No non-internal trigger exists on this relation.
- Live table definition: `id uuid`, `tenant_id uuid`, `member_id uuid`, `changed_by uuid`, `change_type varchar`, `old_data jsonb`, `new_data jsonb`, `created_at timestamptz`.
- Direct privileges for `anon` and `authenticated` were previously observed. The last catalog query also confirmed policy state; this proposal deliberately avoids assuming the role grants from a joined/duplicated catalog query.

## Proposed least-privilege target

1. Enable RLS and FORCE RLS.
2. Remove direct table privileges from `PUBLIC`, `anon`, `authenticated`, and `service_role`.
3. Keep the table owner as the only direct database writer/reader for trigger execution and controlled maintenance.
4. Route authorized history reads through a server-only endpoint after explicit tenant-role authorization. Do not grant direct browser access merely to preserve a UI query.
5. Ensure the audit trigger function is owned by a role that can insert under FORCE RLS (prefer the migration/table owner with a reviewed privilege boundary); use a fixed `search_path`, schema-qualified relation names, and no caller-controlled dynamic SQL.
6. Audit trigger payloads must exclude `phone`, `birth_date`, and all encrypted private payloads. Record change metadata only for private-field changes.

## Candidate SQL (review-only; do not run against Production)

```sql
BEGIN;

ALTER TABLE public.sports_member_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_history FORCE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES
ON TABLE public.sports_member_history
FROM PUBLIC, anon, authenticated, service_role;

-- No direct GRANT to anon/authenticated/service_role.
-- Existing RLS policies may remain as defense-in-depth, but without table
-- privileges they do not create a client-facing access path.

COMMIT;
```

Important: the proposed revoke intentionally removes direct authenticated SELECT. Before approval, confirm no admin page or API depends on direct client reads. If a read path is required, implement it server-side using the existing authorization resolver and return only tenant-scoped, redacted fields.

## Required isolated tests before Production approval

- anon: SELECT/INSERT/UPDATE/DELETE all denied.
- authenticated non-admin: all direct table operations denied.
- authenticated tenant admin: direct table operations still denied; approved server endpoint returns only own-tenant rows.
- service_role: direct table operations denied unless a separately reviewed server operation is explicitly required.
- INSERT/UPDATE on `sports_members`: audit row is written by trigger; private fields never appear in old/new JSON.
- tenant A cannot read tenant B history through the server endpoint.
- FORCE RLS flag is true; no unexpected policy or grant reopens access.
- Trigger owner and function privileges are verified under FORCE RLS.
- Rollback tested on disposable restored database only.

## Stop conditions

Stop if any application code directly queries this table, if trigger owner cannot write under FORCE RLS, if tenant authorization is ambiguous, or if any test needs broader client grants to pass. No Production DDL is included in this package.