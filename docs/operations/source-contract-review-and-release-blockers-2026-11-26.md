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


## Unified source and workflow verification — 2026-11-28

This verification is repository-only plus read-only inspection of the connected Supabase project. It does not authorize or perform a live schema change.

### Historical migration source inventory

The complete recursive Git tree for `security/parallel-hardening-prep-20261126` was inspected (47 migration files; tree response was not truncated). All four historical source files are present in the branch, with these exact blob SHAs:

| Version | Source file | Git blob SHA |
|---|---|---|
| 20261119120000 | `20261119120000_sports_tenant_security_alignment.sql` | `74a71a2575fb488629711bcce2457b1e0191cb16` |
| 20261119150000 | `20261119150000_sports_member_history_hardening.sql` | `7ec79ec9eaaf65e1a67edbe4c058051a88932c69` |
| 20261119180000 | `20261119180000_010_volleyball_operational_module.sql` | `0c7cadf596ffa71e1ad035530c13845aa6bb9966` |
| 20261119200000 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` | `44a87d62b8dc28d25a2b18aabee88e692e2873a5` |

Therefore, the four-version gap is specifically a live migration-ledger/catalog reconciliation issue, not a missing-source-file issue in this branch. Do not insert synthetic ledger rows and do not replay these historical files directly against Production. Their exact source content must be replayed only in a disposable PostgreSQL 17 environment and compared against the restored live snapshot.

### Current live platform and branch state

- Supabase project remains ACTIVE_HEALTHY on PostgreSQL 17.11 in eu-west-1.
- Supabase branch listing returned zero branches; no paid branch or project was created.
- The connected live migration ledger still ends at `20261125095034`; the four versions above remain absent.
- The latest PR #37 head remains `9ad330fa746dcaac2645acbb737257843a346041` at the time of this check.
- PR #37 remains Draft/open and unmerged.

### Workflow evidence tied to the exact head

The GitHub API currently lists CI run #701 and Migration replay/security integration run #498 for the exact head SHA above. Both runs report `completed/failure`, but their job records contain an empty `steps` array and completed almost immediately. This is not evidence of a failing test assertion; it is also not a passing CI result. Treat both checks as unresolved until a run with actual job steps and logs is available. No test success is claimed for this head.

### Backup and restore gate

No backup artifact, checksum, or isolated restore result is available in this workspace. The connected GitHub/Supabase tools do not expose a database dump download or local PostgreSQL restore operation. Do not claim that a backup or restore was executed. Continue only with no-cost source review and CI until an actual dump can be safely restored outside Production. Never place database credentials, connection strings, private member data, or encryption keys in GitHub or chat.

### Current decision

**Production remains NO-GO.** The source files are present, but live ledger/catalog drift, member-history ACL and audit-capture gaps, absent private sidecar, missing Volleyball relations, and the uncompleted backup/restore drill remain blockers. No Production DDL/DML, ACL change, ledger write, merge, deploy, or paid resource creation was performed during this verification.


## Backup artifact discovery and latest release gate — 2026-11-28

The project owner supplied a fresh Termux directory listing for `~/metatya-backups/`. The following local artifacts are reported present:

| Artifact | Reported size | Reported timestamp |
|---|---:|---|
| `ilam-shooting-20261118-144521.dump` | 545 KiB | Nov 18, 14:47 |
| `ilam-shooting-20261118-144521.dump.enc` | 545 KiB | Nov 18, 14:55 |
| `ilam-restore-test.dump` | 545 KiB | Nov 18, 15:01 |
| `final-test-20261118-153453.log` | 3.3 KiB | Nov 18, 15:36 |
| `final-audit-20261118-153726.log` | 772 bytes | Nov 18, 15:37 |
| `git-review-20261118-153818.log` | 8.0 KiB | Nov 18, 15:38 |
| `storage-inventory.txt` | 1.1 KiB | Nov 18, 15:22 |

The main dump's previously recorded SHA-256 is `627390e725c24e65a58069da81196e5fb8b47c65abba5c86471eb6466732f7f2`; its earlier `pg_restore --list` validation was recorded in project history. The directory listing establishes that the restore-test dump and logs exist on the owner's device, but their contents and the actual outcome of the restore test have not been read in this workspace. Do not equate file presence with a successful restore. No repeated file inventory or initial dump validation is requested here.

### Latest GitHub verification for PR #37

- PR #37 is still open, Draft, and unmerged.
- The latest head is `24d876c2c8c6ea67b9fa01b51a4b6c783ec410eb`.
- The combined commit status endpoint returned no status entries.
- Workflow discovery now returns two runs associated with this commit: Migration replay/security integration run `46070393647` and CI run `46070393554`; both are completed with conclusion `failure`.
- The corresponding job records expose no step list or logs (`steps: null`, `logs_url: null`). Therefore the failure cause is not diagnosable from the available GitHub evidence, and neither run proves a test assertion failure or a passing test suite.
- No merge, deployment, or Production change was performed.

### Latest Supabase read-only verification

- Project remains `ACTIVE_HEALTHY`, PostgreSQL 17.11, region `eu-west-1`.
- Supabase branch listing remains empty.
- The migration ledger still ends at `20261125095034`; the four historical versions remain absent.
- Security advisors currently report 10 anon-callable and 11 authenticated-callable SECURITY DEFINER functions, plus leaked-password protection disabled. Three RLS-enabled/no-policy INFO findings remain on `data_bank`, `finance_ledger`, and `monetization_opportunities`; do not add public policies merely to silence these notices.
- Performance advisors report 36 foreign keys without covering indexes and 35 unused indexes. These are review candidates, not automatic instructions to add/drop indexes.
- Health advisor returned no findings.

### Updated release decision

**Production remains NO-GO.** Backup files are now confirmed present on the owner's device, but the existing restore-test log has not yet been inspected and a reproducible isolated PostgreSQL 17 restore is not evidenced in this workspace. The latest CI and migration-replay runs are failures with unavailable job steps/logs. Live schema and ACL defects remain unresolved. No Production DDL/DML, grant/revoke, migration-ledger write, merge, deployment, or paid Supabase resource creation is authorized or performed by this addendum.


## Historical local validation evidence supplied by project owner — 2026-11-28

The project owner supplied the complete contents of `final-test-20261118-153453.log`. This is historical local validation evidence from Git branch `feat/sports-os-integrated-management-v1`, not a CI run for PR #37's current head.

### Reported successful checks

- `npm run typecheck` completed with `tsc --noEmit`.
- `npm run test:security` completed and printed: `METATYA Sports OS static security checks passed.`
- `npm run test:demo` completed and printed: `METATYA Sports OS demo validation passed.`
- `npm run build` completed using Next.js 15.5.29.
- Static page generation completed for 14/14 pages.
- The report lists the home page, login, members, auth callback, middleware, and the displayed API routes as generated successfully.
- Build output contained a compilation warning. The owner describes it as a non-blocking Edge Runtime warning; the supplied excerpt itself does not include the warning's detailed text, so its exact cause remains unverified.

### Evidence scope and limits

This log is useful positive evidence that the named local checks and build passed on the recorded historical branch at the time the log was generated. It does not establish:
- that the same source revision is the current PR #37 head;
- that GitHub Actions on PR #37 passed (the latest recorded CI and migration-replay jobs are completed/failure and expose no steps/logs);
- that migrations replay cleanly against a disposable PostgreSQL 17 database;
- that a real backup restore completed successfully;
- that live tenant isolation, effective grants, audit capture, private-sidecar behavior, storage objects, or end-to-end browser workflows have passed acceptance;
- that production environment variables, domains, secrets, monitoring, backups, and rollback procedures are verified.

### Updated release assessment

The historical local TypeScript/static-security/demo/build checks are now recorded as passed evidence for their reported branch and run. They do not override the outstanding database, migration, restore, current-commit CI, and production-readiness blockers. **Production remains NO-GO pending those gates and the project owner's explicit release approval.** No Production action was performed or authorized by this evidence.


## Additional historical local audit evidence supplied by project owner — 2026-11-28

The project owner supplied the complete contents of `final-audit-20261118-153726.log`. The report identifies itself as `METATYA FINAL AUDIT 03` and records the following local command sequence on 2026-11-18:

```text
npm run test
  npm run typecheck
  npm run test:security
  npm run test:demo
```

### Reported outcomes

- `tsc --noEmit`: completed without a reported error.
- `tests/security-static.mjs`: printed `METATYA Sports OS static security checks passed.`
- `tests/validate-demo.mjs`: printed `METATYA Sports OS demo validation passed.`

The same report records `middleware.ts` importing `createServerClient` from `@supabase/ssr` and lists these modified working-tree paths:
- `sports-os/app/page.tsx`
- `sports-os/eslint.config.mjs`
- `sports-os/lib/core-sports/auth.ts`
- `sports-os/lib/core-sports/services.ts`
- `sports-os/next-env.d.ts`
- `sports-os/package-lock.json`
- `sports-os/package.json`

The modified-path list is evidence of a reported local working-tree state only. It does not identify a commit SHA or prove that those modifications were committed, pushed, or included in PR #37. The supplied log also does not include a production build result, PostgreSQL migration replay, database restore result, browser E2E result, or live-database security test.

### Scope and release impact

This is additional positive historical evidence for the named TypeScript, static-security, and demo checks on the local project state reported on 2026-11-18. It is distinct from the separately supplied `final-test-20261118-153453.log` and does not replace current-head GitHub CI evidence. It must not be described as a pass for PR #37's current head or for the live database.

### Backup/restore determination

This audit log is not a backup/restore report. It contains no `pg_restore` execution result, restore target/version confirmation, schema comparison, aggregate row-count comparison, or post-restore validation. Accordingly, the backup artifact remains reported present on the owner's device, but a successful isolated PostgreSQL 17 restore remains **not evidenced**. No restore success is claimed.

### Updated release decision

The two historical local reports now document successful TypeScript/static-security/demo checks for their reported local state. Current-head CI failures, missing restore evidence, live database ACL/audit gaps, absent private sidecar and Volleyball relations, and outstanding end-to-end acceptance remain release blockers. **Production remains NO-GO.** No live database mutation, migration-ledger write, merge, deployment, or paid resource creation was performed by this update.
