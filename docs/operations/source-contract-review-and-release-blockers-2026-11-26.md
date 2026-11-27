# Source contract review and release blockers

Date: 2026-11-26
Status: read-only source review; no executable migration is approved by this document.

## Corrections and confirmed facts

A prior PR comment incorrectly conflated the `private` schema of the audit trigger function with the schema of its target table. The source migrations are consistent on the table name:
- `20261119120000_sports_tenant_security_alignment.sql` creates `public.sports_member_private`.
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` creates functions in schema `private`, but attaches the private-data audit trigger to `public.sports_member_private`.

Do not rename or move this table based on that earlier mistaken claim.

The live preflight finding that `private.sports_member_private` is absent does not establish that `public.sports_member_private` is absent. Before any migration design, query both exact qualified names, their columns, constraints, ownership, policies, grants, and triggers on the live database and restored snapshot. Compare results with the full migration ledger and app source.

## Confirmed release blockers from the live snapshot

- Four historical migration versions are absent from the live ledger while later versions are present. Direct replay and synthetic ledger insertion remain prohibited.
- `public.sports_member_history` exists with RLS enabled but FORCE RLS disabled.
- Live ACL inspection found broad table-level SELECT/INSERT/UPDATE/DELETE privileges for anon and authenticated on member history.
- No non-internal audit trigger was found on the live member-history relation.
- `private.has_active_tenant_role(uuid,text[])` was not found in the live snapshot.
- The nine Volleyball operational relations were not found in the live snapshot.
- Leaked-password protection is disabled in Supabase Auth and remains a dashboard-side release gate.
- No isolated restore drill, fresh Preview from the reconciliation head, or browser acceptance evidence is available.

## Application contract checks

The member API route uses the public member directory for non-sensitive fields and rejects direct client submission of `phone` and `birth_date`. Its create path validates the sport catalogue selection and writes the selected catalogue identifier. Any repair must preserve that contract and the applicable column-level privileges.

The self-service migrations establish that member-account linking is server-side only: the later migration removes authenticated INSERT on `sports_member_accounts`. Do not restore client INSERT as a shortcut. Renewal requests remain a separate authenticated self-service workflow constrained to the linked member.

## Required next engineering work

1. On an isolated restored database, inventory both `public.sports_member_private` and `private.sports_member_private` exactly; establish whether the public sidecar exists and whether it matches the source migration.
2. Reconcile all five historical source migrations against the actual live catalog and applied ledger. Do not infer that an absent relation from one schema means the intended relation is absent from another schema.
3. Build a forward-only reconciliation migration only after the exact drift is known. It must be idempotent only where safe, fail fast on unexpected definitions, preserve conflicting data, and avoid synthetic historical ledger writes.
4. Repair member-history ACLs and audit capture in isolation. Prove append-only behavior, trigger ownership, SECURITY DEFINER search_path, safe audit payloads, and expected failure behavior. Test anon, authenticated member, tenant admin, and service role separately.
5. Validate tenant isolation, member self-service, sport-catalogue writes, team/competition/match/roster/scoring/review workflows, and all exposed RPC EXECUTE privileges.
6. Run clean historical replay and forward chain from an empty database, plus a separate reconciliation run against a restored live snapshot.
7. Run the full CI suite and dependency audit, deploy a fresh Netlify Preview from the exact reviewed commit, and complete browser acceptance for public and authenticated roles.
8. Obtain separate explicit approval for merge, live migration, and production deployment.

## No-cost constraint

Continue with GitHub source review, documentation, and available free CI. Do not create paid Supabase branches, paid projects, or other billable resources. No production DDL/DML, grants/revokes, migration-ledger writes, merge, or deploy is authorized by this document.

## Release decision

NO-GO for production migration or release until all required gates above have evidence. This review records verified blockers and the safe path forward; it does not claim the system is production-ready.


## Fresh catalog verification — 2026-11-28 (read-only)

A second, schema-qualified inspection was run directly against the connected PostgreSQL 17 project. It returned catalog metadata and privilege flags only; no member contact or birth-date values were selected.

### Sidecar and audit objects

- Neither `public.sports_member_private` nor `private.sports_member_private` exists in the live catalog.
- `public.sports_member_history` exists, is owned by `postgres`, has RLS enabled, and has FORCE RLS disabled.
- No non-internal trigger is attached to `public.sports_member_history`.
- The only non-internal trigger found on the two inspected member relations is `sports_members_tenant_immutable`; no live member-history capture function or private-sidecar audit function with the expected names was found.
- `public.sports_members` and `public.sports_tenant_memberships` both have RLS and FORCE RLS enabled.

### Exact history table grants

The live `information_schema.role_table_grants` result shows:
- `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE.
- `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE.
- `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE.

The existing history RLS policies are limited to authenticated active tenant owners/admins for SELECT and INSERT. These policies do not replace least-privilege table ACLs. The broad grants and absence of an audit trigger remain a release blocker.

### Private column grants

For `sports_members.phone` and `sports_members.birth_date`, the inspected column-level grants returned only `service_role` privileges (SELECT, INSERT, UPDATE, REFERENCES); no `anon` or `authenticated` column-level grants were present in that catalog view. This does not remove the need to verify effective table-level grants and application paths before any future schema change.

### Migration ledger

The live migration list ends at `20261125095034`. The four historical versions below remain absent:
- `20261119120000`
- `20261119150000`
- `20261119180000`
- `20261119200000`

Later migrations are present, so direct replay of the missing historical files is not an acceptable repair. Do not synthesize ledger rows.

### Decision

This fresh inspection confirms the previous NO-GO decision. The next safe engineering action is to build a reproducible disposable PostgreSQL 17 restore and validate a forward-only reconciliation against that copy. The connected live project remains read-only. No DDL, DML, ACL change, migration-ledger write, merge, or deployment was performed.
