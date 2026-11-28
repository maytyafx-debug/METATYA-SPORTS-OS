# Member-private storage cutover runbook

Status: planning only. This document does not authorize a production migration, plaintext backfill, ACL change, merge, or deployment.

## Current verified state on PR #37

- The new API route `/api/sports/members/[memberId]/private` reads and writes only encrypted envelopes through the authenticated RPCs.
- The general members API rejects `phone` and `birth_date` and does not select those columns.
- The member self-service and member-account routes inspected on this branch select only non-private member-directory fields.
- The encrypted sidecar is `private.sports_member_private`; application-layer AES-256-GCM encryption/decryption occurs in the Node.js server runtime.
- Migration `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql` intentionally leaves the historical `public.sports_member_private` table in place and does not backfill it.
- Migration `20261128150000_member_private_service_role_minimal_acl.sql` revokes service_role access to the legacy table, but does not revoke the existing authenticated-role compatibility access.
- Migration `20261128195000_specialist_private_column_acl_hardening.sql` additionally denies direct client-role access to legacy `sports_athlete_profiles.phone`, `birth_date`, and `membership_number`, and temporarily denies direct access to specialist audit history while historical snapshots may contain plaintext. The columns and values remain stored; no backfill or deletion occurred.
- Therefore legacy plaintext may remain in `public.sports_members`, `public.sports_member_private`, and the locked athlete-profile columns. This is not yet a completed storage cutover. Do not describe all legacy private data as inaccessible to every existing integration or external client.

## Phase 0 — inventory and freeze

Before changing access:
1. Inventory every client, server route, scheduled task, edge function, report, export, and integration that reads or writes `sports_members.phone`, `sports_members.birth_date`, or `public.sports_member_private`.
2. Record counts of legacy rows and null/non-null private fields per tenant using a read-only query in an isolated restored copy first.
3. Identify records that exist only in one legacy source, conflicts between the two sources, and duplicate/invalid values. Never silently overwrite a non-null value.
4. Confirm the server runtime has the active key and all historical key versions needed for decryption. Keys must remain secrets outside Git, SQL, browser code, and logs.
5. Freeze any old write path before the backfill window, or implement and verify dual-write with a deterministic conflict policy. Do not run a one-time copy while old writers remain active.

## Phase 1 — isolated backfill rehearsal

1. Restore a verified backup into a disposable PostgreSQL 17 environment.
2. Export only the minimum required legacy fields from that isolated copy into a controlled server-side migration worker. Do not put plaintext in SQL migration files, SQL logs, CI artifacts, or application logs.
3. For each member, validate and normalize the payload, encrypt it in the Node.js server runtime using AES-256-GCM and tenant/member-bound authenticated context, then write the envelope through a narrowly scoped migration mechanism.
4. Make the operation idempotent. Preserve existing encrypted envelopes unless a documented conflict rule explicitly selects a source of truth.
5. Produce counts only: eligible, encrypted, skipped-empty, invalid, conflicting, failed. Never include phone numbers, birth dates, plaintext payloads, ciphertext, nonce, tags, or keys in reports.
6. Verify each migrated envelope can be authenticated and decrypted in the isolated environment; compare normalized values in memory only, then discard them.
7. Verify row counts and per-tenant totals; confirm no plaintext appears in audit history or logs.

## Phase 2 — application cutover

1. Route every read/write through the authenticated owner/admin API and RPC contract. The browser must never receive encryption keys or direct access to the private schema.
2. Update all verified callers, reports, exports, and integrations. Fail closed if a caller still expects the legacy table.
3. Test owner/admin success; coach/staff/member denial; inactive membership denial; cross-tenant read/write denial; unknown member denial; malformed envelope rejection; key rotation and unavailable-key behavior.
4. Run negative checks against direct PostgREST access to both legacy plaintext surfaces and the encrypted sidecar.
5. The specialist athlete-profile columns are now denied through direct client-role ACLs, but their stored plaintext remains. Complete the encrypted backfill and reconciliation before considering column removal. Separately, revoke authenticated compatibility access to `public.sports_member_private` only after all callers are migrated and tests pass. Keep rollback evidence and an approved recovery plan.

## Phase 3 — retention and removal

1. Confirm the agreed retention policy and legal/business requirements before deleting legacy plaintext.
2. Take and verify a protected pre-removal backup.
3. Remove legacy plaintext only in a separately reviewed migration after explicit approval. This is a destructive data operation and must not be bundled into the initial access cutover.
4. Verify catalog ACLs, RLS policies, API behavior, audit metadata, backup/restore, and application telemetry after removal.

## Required acceptance gates

- A verified PostgreSQL 17 restore from the approved backup.
- A complete caller inventory, including code outside this repository.
- Successful isolated backfill rehearsal with reconciliation counts and no plaintext in logs/history.
- Green full CI and migration replay on the exact candidate commit.
- Passing positive and negative tenant/role/RPC/API tests.
- Confirmed server-only key configuration and tested key rotation/recovery.
- Separate explicit approval before any live DDL/DML, plaintext backfill, ACL cutover, deletion, merge, or production deployment.

## Important limitation

A repository-only scan cannot prove that no external client, dashboard, script, integration, or deployed older frontend accesses the legacy table directly. The compatibility table remains available to authenticated users under its existing policy until the cutover gate is completed.

## Specialist profile ACL hardening (repository proposal)

- Migration `20261128195000_specialist_private_column_acl_hardening.sql` denies direct anon/authenticated/service_role access to the legacy athlete profile `phone`, `birth_date`, and `membership_number` columns. Non-private profile columns remain available to authenticated owner/admin users under the existing tenant RLS policy.
- The same migration blocks direct reads/writes of specialist audit history until historical plaintext snapshots have a reviewed cleanup and a redacted read path. It deliberately does not mutate historical rows.
- The read-only assertion file `tests/member-private-specialist-column-acl-assertions.sql` is included in the migration replay workflow.
- This ACL restriction is not an encryption/backfill or deletion. Existing plaintext values remain in the database and require a separate isolated rehearsal, explicit approval, and verified backup before any destructive cleanup.


## Legacy ACL verification gates

Two SQL files separate the temporary compatibility state from the future cutover acceptance state:

- `tests/member-private-legacy-current-state-assertions.sql` characterizes the current migration contract on a disposable PostgreSQL 17 database: the legacy table retains ENABLE/FORCE RLS; authenticated retains compatibility CRUD grants; the four known RLS policies bind SELECT/INSERT/UPDATE to active tenant owner/admin and DELETE to active tenant owner; anon and service_role have no direct table access; PUBLIC has no direct table/column grants; and the encrypted read RPC remains authenticated-only.
- `tests/member-private-cutover-acl-assertions.sql` is a future-only, read-only catalog acceptance gate. It must fail against the current compatibility state. Run it only after a separately reviewed cutover migration has revoked all direct API-role and PUBLIC table/column privileges on the legacy plaintext table and removed its compatibility policies. It also requires no direct API-role/PUBLIC access to the encrypted sidecar and authenticated-only RPC execution.

Neither file performs GRANT/REVOKE, DDL, or DML. Neither is wired into the current CI workflow. The current-state test does not prove deployed/live ACL state, and the future gate does not replace role-behavior tests for owner/admin, coach/staff/member, anon, service_role, and cross-tenant RPC denial. Both SQL files remain unexecuted until a disposable PostgreSQL 17 environment is available.


## Specialist API plaintext-write audit

The branch review of the current specialist and member API routes found:

- `POST /api/sports/specialists` and `PUT /api/sports/specialists/[memberId]` accept the explicit `privateData` payload, validate it, encrypt it in the Node.js runtime with tenant/member-bound AES-GCM context, and pass only the encrypted envelope to their atomic RPCs.
- The create/update RPC migrations write the envelope to `private.sports_member_private`; their signatures contain no plaintext phone or birth-date parameters. Both require `auth.uid()`, an active owner/admin membership for the supplied tenant, and a member row belonging to that tenant for updates. EXECUTE is granted to authenticated only.
- The legacy `create_sports_specialist` plaintext-phone RPC is revoked from PUBLIC, anon, authenticated, and service_role.
- The generic `POST /api/sports/members` explicitly rejects `phone` and `birth_date`; its GET selects only directory fields. Member self-service and account-link/provision routes reviewed here select only non-private directory/account fields. The dedicated private member API uses the encrypted-envelope RPCs.
- The athlete-profile ACL migration removes table and column grants before restoring only a minimal safe metadata column contract; it separately blocks direct reads of potentially unredacted specialist history. The corresponding catalog assertion file checks those private-column/history boundaries.

The specialist SQL integration test was extended with negative cases for coach update and cross-tenant update, in addition to the existing create-denial cases. This is a repository-level source review, not proof that every external client, old deployed frontend, script, or integration has been inventoried. SQL integration and catalog assertions have not yet been executed against PostgreSQL 17; no live database was changed.

## Audit history, reports, and read-path review

A source review on this branch covered the member and specialist history migrations/triggers, the management reports endpoint, the member directory/self-service endpoints, and the dedicated specialist create/update routes:

- The member-history trigger in `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql` removes `phone` and `birth_date` from both old/new JSON snapshots. If either changes, it records only boolean metadata markers; the encrypted-sidecar trigger records record-presence metadata and never serializes ciphertext, nonce, or authentication tags.
- The specialist-profile audit function in `20261128170000_specialist_profile_audit_private_redaction.sql` removes `phone` and `birth_date` from old/new JSON snapshots and records boolean markers only. The earlier trigger implementation in the historical migrations captured full row JSON; the new function replaces that behavior for future writes.
- Historical specialist snapshots are not rewritten by the redaction migration. Migration `20261128195000_specialist_private_column_acl_hardening.sql` therefore revokes direct access to the specialist history table for anon, authenticated, and service_role until a separately reviewed historical cleanup and safe read path exist. The migration retains the rows.
- The management report route returns tenant-scoped aggregate counts only. Its JSON and CSV outputs contain totals and booking-status counts; it does not select member-private columns or query either private sidecar/history table.
- The reviewed member directory and member self-service routes do not select `phone` or `birth_date`. The specialist create/update routes accept private data only to validate and encrypt it in Node.js before calling the encrypted RPCs.

New regression coverage:
- `tests/member-private-report-and-audit-contract.test.ts` checks the report output/read contract and the member/specialist audit redaction definitions. It is included in `npm run test:security`.
- `tests/member-private-specialist-audit-redaction-assertions.sql` now requires all three specialist audit triggers, verifies the redaction markers/function definition, checks that API roles cannot directly read specialist history, and fails if historical rows still contain phone/birth-date JSON keys.

Limitations: source-level tests do not prove runtime behavior or the absence of external callers. The SQL assertion is a read-only acceptance check and has not been run against PostgreSQL 17. If historical specialist rows contain private keys, the assertion intentionally fails; no historical rows were modified or deleted in this work. No live SQL, migration, merge, or deployment was performed.

## Public website and anonymous API privacy review

The public website data path was reviewed on this branch:

- `app/public/page.tsx` consumes only the public sports feed endpoint. `app/api/public/sports-feed/route.ts` delegates to tenant-slug-scoped publication RPCs for feed items, announcements, directory entries, and honors; it does not query member, athlete-profile, or encrypted-private tables.
- The public event/result feed RPC returns only explicitly published events and results, and requires the active tenant slug. The public announcement RPC returns only active-tenant announcements within their publication window.
- The public directory RPC reads only `sports_public_directory` rows where `is_public = true`. Its `public_phone` and `public_address` fields are intentionally publishable directory contact details, not member-private contact fields. The public landing page currently does not render the phone field.
- The public honors RPC requires `is_public = true`, approved consent whenever a recipient display name is present, and guardian confirmation for a minor. It projects display/achievement fields only. The separate Hall of Fame endpoint also filters to approved records and consent/guardian gates, and uses an explicit display-field projection.
- Public membership and facility inquiry endpoints accept applicant/guardian contact data only as submission inputs. They do not expose a public GET/list endpoint for those submissions. The reviewed management queue APIs require an authenticated tenant manager (or the configured facility staff role) and return `private, no-store`.
- The public facility endpoint returns public facility details and approved occupancy time ranges; contact details submitted in a facility inquiry are not included in those outputs.

Regression coverage added:
- `tests/public-sports-privacy-contract.test.ts` checks public feed RPC boundaries, publication filters, consent gates, explicit public-directory contact fields, and the absence of public inquiry read handlers.
- The test is included in `npm run test:security`.

Important distinction: public directory telephone/address fields are deliberately public when a manager publishes a directory entry. Applicant and guardian phone numbers submitted through public inquiry forms are personal data and remain in the protected inquiry workflow. Public biographies/descriptions are human-authored content; review before publication is still required to prevent someone from inserting personal contact details into free-text copy.

Limitations: these are source-level contract checks. They have not been executed in the repository checkout or against PostgreSQL, and no live data or ACL was changed. The database RPCs and grants still require isolated PostgreSQL 17 replay plus role-based anonymous/authenticated integration tests before production approval.

## Storage, uploaded files, and download authorization review

The repository's storage surface was reviewed on this branch:

- The `sports-honors` bucket is configured private, with an 8 MiB file-size limit and an allowlist of JPEG, PNG, WebP, AVIF, and PDF MIME types. The upload API independently checks file signatures and enforces the same size ceiling.
- `POST /api/sports/hall-of-fame/upload` requires a resolved tenant and owner/admin membership. It generates a random object name under `<tenant UUID>/hall-of-fame/`, rejects unsupported or mismatched content, and uploads with `upsert: false`. The response is `private, no-store`.
- Storage manager SELECT/INSERT/DELETE policies parse the first path segment as a tenant UUID and require the current authenticated user to have an active owner/admin membership in that exact tenant. This prevents an administrator of one tenant from directly accessing another tenant's private files through these policies.
- Public storage SELECT is not bucket-wide. It delegates to `can_read_public_sports_honor_image`, whose active-tenant replacement checks the associated `sports_honors` row, `is_public`, consent approval, and guardian confirmation for a minor.
- The public sports-feed RPC filters published honors by tenant slug and publication/consent rules before the server requests a short-lived signed image URL. The Hall of Fame API similarly filters approved records and only signs the `image_url` field. The public Hall of Fame projection does not return `document_url`; uploaded PDF documents therefore do not enter that public image flow.
- The legacy `paid-packs` bucket is also configured private. No application-level upload/download route referencing that bucket was found in the reviewed repository tree.

Regression coverage added:
- `tests/sports-storage-privacy-contract.test.ts` checks private bucket configuration, upload authorization and validation, tenant-prefixed paths, manager policy conditions, public publication gates, signed-image behavior, and exclusion of Hall of Fame document URLs from the public projection. It is included in `npm run test:security`.
- `tests/sports-storage-rls-assertions.sql` is a read-only catalog assertion for bucket privacy/size, manager storage policies, and public-image function gates. It is intended for a disposable PostgreSQL/Supabase-compatible environment.

Limitations and follow-up:
- The SQL catalog assertion and role-based cross-tenant upload/download tests have not been executed. Source assertions do not replace actual signed-in user tests for tenant A versus tenant B, anon, and authenticated roles.
- The upload endpoint currently accepts PDFs in the same private bucket; the reviewed public listing does not expose document paths. A separate authenticated document-download workflow should be implemented and tested before documents are presented as a user-facing feature.
- This review covers repository-tracked application code and migrations only. It does not establish the absence of manually created buckets, external clients, or old deployed clients outside this repository.
- No live Storage policy, object, bucket, database, or production deployment was changed.

## Management report, CSV export, and print/download privacy review

The report feature currently exposes `GET /api/sports/reports` with JSON and CSV formats only; the reviewed application tree contains no server-side Excel/XLSX or PDF report export endpoint and no dedicated print route for management reports.

Verified source-level controls:
- The report API resolves the request tenant server-side and permits only `owner`, `admin`, or `staff`.
- Member, event, result, facility, and booking aggregate queries are each constrained by the resolved `context.tenantId`; the browser-provided `x-tenant-id` is only an input to tenant resolution and is not used as a database filter directly.
- The report selects counts only and emits aggregate totals/status counts. It does not select member names, phone numbers, birth dates, encrypted private payloads, or member-private sidecar rows.
- Both JSON and CSV responses use `Cache-Control: private, no-store`. The browser requests the API with `cache: no-store` and downloads the CSV blob returned by that API.
- CSV output uses fixed server-authored labels and numeric aggregate values; user-supplied strings are not interpolated into CSV cells, reducing spreadsheet formula-injection exposure in this endpoint.
- The reports UI loads active memberships and sends the selected tenant ID in the request header. The API independently resolves and authorizes that tenant; client-side role checks are only a UI affordance, not the security boundary.

Regression coverage added:
- `tests/sports-report-export-privacy-contract.test.ts` contains five source-contract checks for role authorization, tenant predicates on each report source, aggregate-only projection, non-cacheable JSON/CSV output, fixed CSV columns, and browser request/download behavior.
- The test is registered in `npm run test:security`.

Limitations:
- These are source-level checks. They do not replace runtime requests using two real tenant memberships, role-negative tests, response-body inspection, or browser download tests.
- There is no dedicated Excel, PDF, or print-report workflow in the reviewed application tree. If introduced, each export must call the same server-side tenant authorization boundary and use an explicit field allowlist; client-side filtering must never be treated as access control.
- No live database, export data, files, or production settings were changed.
