# Service-role access inventory — route-level review

Review target: `security/parallel-hardening-prep-20261126` at commit `ef085a80dbdac3f4afe113e29bb604874a85da8d`.

Scope: all 38 TypeScript API route files under `app/api/`, the shared `lib/supabase/admin.ts` factory, and the tenant resolver. This is a source-code inventory, not a live database ACL audit.

## Service-role client factory

`lib/supabase/admin.ts` creates a server-side Supabase client from `SUPABASE_SERVICE_ROLE_KEY`. The key is not exposed by a `NEXT_PUBLIC_` variable. The factory disables persisted/refreshable client auth state.

## Verified call sites and data access

| Route | Service-role operations | Tenant / authorization boundary | Access to `sports_members` private fields |
|---|---|---|---|
| `app/api/sports/member-accounts/route.ts` | Reads a member row by `id`; reads active member-role tenant memberships; reads/inserts `sports_member_accounts` links | `resolveTenant`, `canManageMemberships`, and explicit `tenant_id` filters | No. Member lookup selects only `id`. |
| `app/api/sports/member-accounts/provision/route.ts` | Reads member `id,full_name`; creates/deletes an Auth user for compensation; inserts tenant membership and member-account link | `resolveTenant`, `canManageMemberships`, member lookup scoped by `tenant_id` | No. Selects only `id,full_name`. |
| `app/api/sports/hall-of-fame/[id]/route.ts` | Reads and updates one Hall of Fame record | `resolveTenant`, `canManageMemberships`, record filtered by `id` and `tenant_id` | No `sports_members` access. |
| `app/api/sports/hall-of-fame/manage/route.ts` | Reads Hall of Fame management list | `resolveTenant`, `canManageMemberships`, filtered by `tenant_id` | No `sports_members` access. |
| `app/api/sports/hall-of-fame/route.ts` | Public GET resolves the configured active tenant, reads approved/consented Hall of Fame records and creates signed image URLs; manager POST inserts a record | Public GET requires configured tenant slug and filters active tenant, approved status, approved consent, and guardian consent for minors. POST uses `resolveTenant` and `canManageMemberships`. | No `sports_members` access. |

## Private member field path

- `app/api/sports/members/route.ts` uses the authenticated tenant client, selects an explicit non-private member field list, and rejects `phone` or `birth_date` in the create payload.
- `app/api/sports/member-self-service/route.ts` uses the authenticated tenant client for member/self-service data; it does not instantiate the service-role client.
- `app/api/sports/members/[memberId]/private/route.ts` is the dedicated server-side encrypted private-data API. Its database envelope operations go through the authenticated RPC path, not a direct service-role table query.
- In the reviewed API routes, no service-role call selects or writes `sports_members.phone` or `sports_members.birth_date`.

## Decision and remaining risk

1. **Do not revoke `service_role` globally or across unrelated tables.** Existing account-linking, Auth provisioning, and Hall of Fame routes still depend on elevated server-side operations. Apply table-specific least-privilege grants only after each call site has been inventoried. The member-data migrations now retain only the directory-column reads needed by account-linking routes, revoke direct access to both private sidecars, and remove `service_role` access to member history because that role bypasses RLS.
2. The route-level inventory shows no current service-role application query for the legacy plaintext private columns. This is useful evidence, but it does **not** prove those columns are inaccessible to every server-side script, Edge Function, external integration, or database role.
3. The legacy plaintext columns and their live ACLs still require a separate migration/retirement plan. Keep the encrypted sidecar path and authenticated RPC boundary; do not remove legacy columns or alter live grants until all readers/writers, backups, and restore compatibility are accounted for.
4. Next verification should enumerate non-route consumers (scripts, scheduled jobs, Edge Functions, and external integrations), then run isolated PostgreSQL privilege assertions for `anon`, `authenticated`, and `service_role`. No live ACL changes are authorized by this review.

## Verification limits

This review used source files at the stated PR head. It did not execute SQL, inspect production runtime traffic, change Supabase grants, merge the PR, or deploy the application.

## Follow-up ACL hardening added to this PR

A subsequent migration, `20261128150000_member_private_service_role_minimal_acl.sql`, now:
- Revokes broad table privileges on `public.sports_members` from `service_role`, then grants only column-level SELECT on `id`, `tenant_id`, and `full_name` for the two account-management lookups identified above.
- Revokes direct table and column privileges from `service_role` on both `private.sports_member_private` (encrypted sidecar) and `public.sports_member_private` (legacy plaintext compatibility table).
- Revokes direct table and column privileges from `service_role` on `public.sports_member_history`; tenant-scoped RLS is meaningful only for the authenticated client role because `service_role` bypasses RLS.
- Leaves the authenticated, tenant-scoped SECURITY DEFINER RPCs as the intended access boundary for encrypted envelopes.

The SQL assertion suite was updated to verify this narrower contract. These changes are committed to the PR branch only; they have **not** been applied to the live Supabase database. PostgreSQL replay is still required before this ACL change can be considered validated.


## Follow-up repository-wide consumer inventory

Reviewed the complete tracked Git tree at commit `42abe45bb3992b50eedd7ecac68eb48f85f2e7af` (226 tracked files; tree response was not truncated), then inspected the deployment workflows, package scripts, the only tracked manual SQL bootstrap script, the shared admin-client factory, and the member-history/private-data migrations.

- No `supabase/functions/` Edge Function directory or tracked scheduled-job/worker implementation exists in this repository tree.
- The `scripts/` tree contains only `scripts/manual/bootstrap_ilam_football_tenant.sql`; it does not instantiate a Supabase service-role client or query the member-history/private-data relations.
- `package.json` defines build, lint, typecheck, test and local Next.js commands; it contains no cron, queue, worker, or scheduled task command.
- The inspected GitHub Actions workflows are CI and migration replay workflows. They are not scheduled application jobs. No service-role key reference was found in their workflow source.
- The tracked application-side service-role factory remains `lib/supabase/admin.ts`; its API call sites are covered by the route-level inventory above.
- Migration history includes an earlier broad `service_role` SELECT grant on `sports_member_history` in `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`. The later `20261128110000` migration removes that grant and grants history SELECT only to `authenticated`; `20261128150000` adds a final explicit table/column revoke for `service_role`. The final ACL assertion now rejects table-level and column-level SELECT or mutation privileges for that role on member history.

### Scope limitation

This is a complete inventory of the tracked repository tree at the cited commit, not a complete inventory of the deployed Supabase project. It cannot rule out dashboard-created Edge Functions, external schedulers, integrations, manual SQL run outside this repository, or secrets and consumers configured in Netlify/Supabase dashboards. Those external consumers remain unverified. No live database, deployment, or secret settings were changed.


## Production dependency and deployment-alignment check — 2026-11-29

Review target: `security/parallel-hardening-prep-20261126`. This is a read-only follow-up to the route and environment inventory above.

### Current branch call-site confirmation

The five API route files listed in the inventory were re-fetched from the review branch and each directly imports or invokes `createSupabaseAdminClient()`:

- `app/api/sports/member-accounts/route.ts`: both collection GET and link-creation POST depend on the admin client. Missing server configuration is mapped to HTTP 503 with a configuration-unavailable response.
- `app/api/sports/member-accounts/provision/route.ts`: account provisioning creates the admin client before its elevated Auth/database operations; missing configuration is mapped to HTTP 503.
- `app/api/sports/hall-of-fame/[id]/route.ts`: status update depends on the admin client and maps unavailable service/configuration to HTTP 503.
- `app/api/sports/hall-of-fame/manage/route.ts`: management list depends on the admin client and maps failures to HTTP 503.
- `app/api/sports/hall-of-fame/route.ts`: public GET and manager POST both instantiate the admin client; failures are mapped to HTTP 503.

The shared factory in `lib/supabase/admin.ts` throws when either `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is absent. The route handlers above do not all expose the same error text, but the missing-key dependency is real and server-side.

### Netlify deployment provenance

Read-only inspection of the Primary Netlify site found:

- The currently published deploy is `6afd72a372f85b3032ff01f4`, state `ready`, created 2026-11-18.
- Its recorded branch is `feat/sports-os-integrated-management-v1` and its commit URL points to `maytyafx-debug/ilam-shooting`, commit `d14108c39058863c840a857c55df10c966131ae5`. It is not evidence that the current `METATYA-SPORTS-OS` review branch is deployed.
- The two latest listed Production deploy attempts, both from `main` on 2026-11-28, were `skipped` because account credit usage was exceeded. A skipped deploy is not a failed build and does not establish that the current review branch was deployed.
- The site-level observability queries for the preceding 24-hour window returned empty URL/function/status-code aggregates and no matching request-log rows for the five route paths. Empty observability results are not proof that no requests occurred or that an endpoint is healthy.
- Supabase unified logs exposed 22 `edge_logs` entries in the inspected window, but this aggregate count alone does not identify calls to these application routes.

### Operational conclusion

1. The repository has a confirmed server-side Service Role dependency in five API route files.
2. The live Netlify Primary environment inventory previously found `SUPABASE_SERVICE_ROLE_KEY` absent. Therefore, if the currently inspected code is deployed to that environment without the variable, these route paths will return their configuration/unavailable responses rather than complete the elevated operations.
3. The currently published Netlify deploy is from a different repository and older branch. Consequently, the current live site's behavior cannot be inferred from the present review-branch source.
4. The two recent Production deploys were skipped for account-credit reasons. No deploy was started or retried in this review.
5. No secret values were read, created, or changed. No Netlify environment settings, Supabase data/ACLs, migrations, GitHub merge state, or deployment state were modified.

### Remaining evidence needed

- Establish which repository/branch is intended to own the Primary Netlify site's production deployment before treating this site as the deployment target for `METATYA-SPORTS-OS`.
- Obtain a successful deploy of the intended reviewed commit only after the owner authorizes deployment and the account-credit blocker is resolved without purchasing or upgrading anything unless separately approved.
- After that deploy, verify server-only runtime configuration through an authorized secret-presence check and exercise the five routes with safe test identities. Do not log or expose secret values.
- Until then, classify the Service Role production dependency as **confirmed in source, configuration absent in the inspected Netlify environment, deployed-code applicability unproven**.

## Production dependency and route failure behavior — 2026-11-29

Follow-up source trace at `security/parallel-hardening-prep-20261126` inspected the five API routes importing `createSupabaseAdminClient()` and the shared factory.

### Factory behavior

`lib/supabase/admin.ts` reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. If either is absent/blank, it throws `Server-side Supabase service role configuration is missing.` The key is not read from a browser-visible variable and the client disables persisted/refreshable auth state.

### Route-level behavior when the key is absent

| Route | Methods | Missing-key behavior | Elevated operation |
|---|---|---|---|
| `/api/sports/member-accounts` | GET, POST | Local factory wrapper catches and returns HTTP 503 with a configuration message | Tenant membership/link reads and member-account insert |
| `/api/sports/member-accounts/provision` | POST | Local try/catch returns HTTP 503 | Auth user create/delete compensation; tenant membership and account-link writes |
| `/api/sports/hall-of-fame/[id]` | PATCH | Outer try/catch returns HTTP 503 | Read consent state and update approval state |
| `/api/sports/hall-of-fame/manage` | GET | Outer try/catch returns HTTP 503 | Tenant-scoped management list |
| `/api/sports/hall-of-fame` | GET, POST | Outer try/catch returns HTTP 503 | Public approved/consented list and signed image URLs; manager insert |

The source therefore establishes deterministic route-level 503 handling when the factory cannot be initialized. It does not establish that every route has recently been invoked in production or that the currently published deploy has the variable.

### Netlify Primary read-only observation

On 2026-11-29, the Primary site project record reported a currently published deploy in state `ready`. The five most recent deploy records included two `main` / `production` deploys marked `skipped` with the explicit reason `account credit usage exceeded`; this is a deploy scheduling/account-credit condition, not evidence of a source build failure.

A read-only observability query for the preceding 24-hour window returned empty result sets for top functions, status-code counts, URLs, and a request-log query filtered to the five route paths above. This means the connector supplied no matching observations in that queried window; it is **not** proof of zero traffic, absence of errors, or successful route execution. Function-level runtime logs were not available in the returned evidence.

### Operational conclusion

- `SUPABASE_SERVICE_ROLE_KEY` is a required server-runtime dependency for these five routes, consistent with `.env.example`.
- Its absence would cause the route-specific 503 responses described above; the current published deploy's actual secret presence remains unverified by this inspection.
- Do not infer that the two skipped deploys caused the current published deploy to fail.
- Provisioning the key, changing its scope, retrying a deploy, or changing account billing/credits requires separate explicit authorization. Keep it server/Functions-runtime-only; never expose it to browser bundles.
- No secret values were read, generated, or changed. No route was invoked, no deployment was started, and no live Supabase DDL/DML/ACL/policy was executed.

## Athlete account provisioning consistency and email-ownership review — 2026-11-29

Source-reviewed:
- `app/api/sports/member-accounts/provision/route.ts`
- `app/api/sports/member-accounts/route.ts`
- `lib/tenancy/resolve-tenant.ts`
- `lib/tenancy/permissions.ts`
- `tests/tenant-permissions.test.ts`

### Verified controls

- Both account-management routes resolve the caller from the authenticated Supabase session and an active tenant membership.
- The provisioning route additionally requires `canManageMemberships`, currently limited to `owner` and `admin`.
- The member record is looked up with both member ID and active tenant ID before provisioning.
- The route assigns the new tenant membership the fixed `member` role; the request cannot choose a privileged role.
- The existing-account linking route checks that the target user already has an active `member` membership in the same tenant.
- The permission unit test covers owner/admin allowed and ordinary member/referee/coach/staff denied for membership management. This is source inspection of the test, not evidence that the test was executed in this step.

### Findings requiring remediation design

**P1 — Email ownership is represented by a client-supplied boolean, not verified proof.**
The route accepts `email_ownership_confirmed === true` from the request body and then calls Auth Admin `createUser` with `email_confirm: true`. The boolean does not prove control of the mailbox. This design can create an already-confirmed account for an address supplied by an authorized manager without an email challenge. A manager's tenant permission does not itself establish that the athlete owns that address.

Preferred direction: use an invitation/confirmation flow that sends a verification link to the submitted address and does not grant an authenticated active member session or mark the address confirmed until the identity provider verifies it. If a separate administrator-assisted exception is needed, define an auditable, explicit policy and do not treat a request boolean as proof.

**P1 — Multi-system provisioning is a saga with unchecked compensation results.**
The route performs Auth user creation, tenant-membership insert, then member-account link insert as separate operations. On the latter two failures it attempts compensating deletes, but ignores errors returned by `deleteUser` and membership deletion. The response can therefore claim that compensation occurred even when the compensating operation itself failed. This can leave an orphan Auth user or active tenant membership. No atomic transaction spans Supabase Auth and Postgres.

Preferred direction: make provisioning stateful and idempotent. Persist a server-generated operation/idempotency identifier and explicit pending/complete/compensation-required states; verify each compensation result; retain a reconciliation path for incomplete operations; and return a non-success state that does not falsely claim cleanup when cleanup is unverified. Do not attempt to simulate a cross-service SQL transaction.

**P2 — Password is accepted as a manager-supplied request field.**
The route accepts an initial password in the JSON body and passes it to Auth Admin. Source inspection does not show whether callers, browser state, telemetry, or upstream logging retain it. Avoiding an administrator-selected password and using a verified invitation/set-password flow reduces handling and disclosure surfaces.

### Remaining verification before code changes

- Inspect database uniqueness and foreign-key constraints for `sports_member_accounts` and `sports_tenant_memberships`, including whether a member or user can be linked more than once and the intended one-to-one/one-to-many cardinality.
- Inspect all UI callers and tests for the provisioning endpoint and current password handling.
- Define invitation expiry, resend, duplicate-email, already-registered-user, cancellation, and tenant-removal behavior.
- Add failure-injection tests for each stage and each compensation failure; assert that incomplete operations remain discoverable and recoverable.
- Reconcile the desired flow with the existing-account linking route so account ownership is verified without permitting cross-tenant linking.

No application code, database schema, Auth user, membership, account link, secret, or deployment was changed in this review. No live Supabase write was performed.

## Live uniqueness and referential-integrity review for account links — 2026-11-29

Read-only catalog inspection of the live Supabase project `megbqtoihsuouiaxpifl` (PostgreSQL catalog; no row values selected):

### `public.sports_member_accounts`

- Primary key: `id`.
- Unique `(tenant_id, member_id)`: one linked account at most per member within a tenant.
- Unique `(tenant_id, user_id)`: one member-account link at most per user within a tenant.
- Foreign keys:
  - `(member_id, tenant_id)` -> `sports_members(id, tenant_id)`, ON DELETE CASCADE.
  - `tenant_id` -> `sports_tenants(id)`, ON DELETE CASCADE.
  - `user_id` -> `auth.users(id)`, ON DELETE CASCADE.
  - `linked_by` -> `auth.users(id)`, ON DELETE SET NULL.

### `public.sports_tenant_memberships`

- Primary key: `id`.
- Unique `(tenant_id, user_id)`: one membership row per user per tenant, regardless of membership status.
- Foreign keys:
  - `tenant_id` -> `sports_tenants(id)`, ON DELETE CASCADE.
  - `user_id` -> `auth.users(id)`, ON DELETE CASCADE.
- Role and status CHECK constraints restrict values to the declared role/status sets.

### Integrity conclusions

1. The live unique indexes prevent duplicate account links for the same member/tenant and prevent one user from linking to multiple member records within the same tenant. A user can still have separate links in different tenants, consistent with tenant-scoped uniqueness.
2. The membership unique constraint prevents inserting a second membership row for the same user/tenant, even if an earlier row is `left` or `suspended`. Re-provisioning must therefore define reactivation/update behavior rather than assume a fresh insert will work.
3. **A database-level cross-table invariant is not present:** `sports_member_accounts` has no foreign key to `sports_tenant_memberships` (nor a composite constraint proving that the linked user has an active `member` role in the same tenant). The route currently checks this in application logic for existing-account linking, while the provisioning route creates both rows in sequence. Other privileged writers or future code paths could create a link without the matching membership unless all writes are constrained through a trusted transactional RPC or equivalent database enforcement.
4. The composite member/tenant foreign key does prevent a link from pairing a member ID with a different tenant ID. Auth-user deletion cascades to both membership and account-link rows; member or tenant deletion also cascades to account links. These cascades help cleanup but do not make the three-step Auth/Postgres provisioning workflow atomic.
5. A failed attempt to create a new membership because a `left` or `suspended` row already exists is currently treated as a generic membership-insert failure; the route then attempts to delete the newly created Auth user. This is safe only if the deletion result is checked and the operation is reconciled when deletion fails.

### Non-destructive remediation direction

- Keep the existing unique constraints; do not weaken tenant scoping.
- Define whether rejoining should reactivate an existing membership row or require a reviewed lifecycle transition. Do not delete historical membership rows merely to make provisioning succeed.
- Move the membership + member-account link database writes behind a narrowly scoped transaction/RPC that validates tenant, member, user, role, status, and uniqueness together. Keep Auth user creation as a separately tracked saga step with idempotency and verified compensation.
- If direct table writes remain, add a database-enforced consistency mechanism only after reviewing all existing writers and lifecycle transitions; avoid a simplistic FK that cannot express active-role semantics.
- Add tests for same-tenant duplicate member, same-tenant duplicate user, cross-tenant reuse, historical `left` membership, suspended membership, mismatched tenant/member, and failures at each saga stage.

This review read catalog metadata only. It did not inspect member names, emails, phone numbers, account IDs, or other personal row data. No DDL/DML, ACL, policy, Auth, or application-code change was performed.

## Account and membership table write-path review — 2026-11-29

Reviewed the two known application API handlers on the active hardening branch:
- `app/api/sports/member-accounts/route.ts`
- `app/api/sports/member-accounts/provision/route.ts`

Read-only live database inspection covered grants, RLS policies, routines referencing either table, and table triggers.

### Application write paths verified

1. `POST /api/sports/member-accounts` is the existing-account link writer. It resolves the authenticated tenant, requires membership-management permission, validates the member under the resolved tenant, verifies an active `member` membership for the target user in the same tenant, then inserts the link with the server-derived `linked_by`.
2. `POST /api/sports/member-accounts/provision` creates an Auth user, inserts an active `member` tenant membership, then inserts the member-account link. Its compensation results remain unchecked as documented above.
3. The GET handler in `member-accounts/route.ts` is read-only. It uses the admin client for membership candidates and links, and the authenticated tenant client for member records.
4. The live routine source scan found no deployed database function that writes to either account/membership table. The one function that reads membership for authorization is not a writer. A related specialist-creation function inserts a `sports_members` row and profile, but does not write either account/membership table.
5. The live catalog reports no user-defined triggers on either target table.

### Live database access boundary

- RLS is enabled on both tables.
- No row-level policies were returned for either table in the live `pg_policies` inspection.
- `authenticated` has SELECT table privilege only; no direct INSERT, UPDATE, or DELETE grant was found.
- `service_role` has broad table privileges including INSERT, UPDATE, and DELETE and bypasses RLS.
- Therefore, ordinary authenticated browser clients cannot directly write these tables through their table grants. The two server routes use the privileged admin client, so their application-level validation is the effective write boundary for those paths.
- This does not constrain other trusted server code, service-role credentials, SQL operators, or future privileged writers. The live catalog scan cannot prove that no such external writer exists.

### Security assessment

The two identified route handlers enforce tenant and role checks before writes, and the existing-account link path verifies the target's active member membership. However, the consistency invariant is not enforced by RLS, a trigger, or a database write RPC. It remains dependent on every privileged writer preserving the same checks. The provision route's sequential multi-system workflow and unchecked compensation remain the most direct operational integrity gap.

### Scope limitation and next verification

The GitHub code-search connector did not return indexed results for these table names, so this review is not an exhaustive repository-wide callsite proof. The two known route files were fetched directly from the active branch and inspected. Before treating the route inventory as exhaustive, obtain a complete source-tree/code-search inventory for all `sports_member_accounts` and `sports_tenant_memberships` references, including server actions, scripts, jobs, tests, and any separate deployment repository. Then review every privileged writer against the same tenant/member invariants.

No application code, database object, grant, policy, Auth user, row data, or deployment was changed in this review. Live queries were read-only; no personal row values were selected.

## Concurrent requests, idempotency, and failure-stage assessment — 2026-11-29

This is a source-and-constraint assessment, not a concurrency test run. The two route handlers were read from the active hardening branch; the live unique constraints and grants were inspected read-only.

### Existing-account linking (POST /api/sports/member-accounts)

- Two concurrent requests attempting to claim the same member in one tenant, or the same user in one tenant, are serialized by the existing unique constraints. At most one insert can succeed for each uniqueness dimension; the losing request should receive PostgreSQL unique violation 23505, which the route maps to HTTP 409.
- The membership check and link insert are separate operations. Membership can be suspended or changed after the check and before the insert. The link table has no database invariant requiring the target membership to remain active with role member; therefore a time-of-check/time-of-use race remains.
- The route does not accept a client tenant ID; it uses the resolved tenant context. This reduces caller-controlled tenant substitution on this path.

### New-account provisioning (POST /api/sports/member-accounts/provision)

- Two concurrent requests for the same email rely on Auth's duplicate-email behavior; there is no application idempotency key or durable provisioning operation record.
- Two requests for the same member with different emails can both create Auth users and memberships because membership uniqueness is per tenant/user, not per member. The member-account unique constraint should allow only one final link. The losing request enters compensation, but current code does not inspect the membership-delete or Auth-delete result.
- Concurrent changes to the manager's membership after resolveTenant and before the privileged writes are not revalidated at the point of each write. This is another privileged workflow time-of-check/time-of-use gap.
- Failure after Auth creation but before membership insert attempts Auth deletion; its result is ignored. Failure after membership creation attempts membership deletion and Auth deletion; both results are ignored. The returned Persian message therefore cannot establish that cleanup actually completed.
- A retry after partial failure has no durable operation state to reconcile. The caller may see a generic conflict while orphaned Auth or membership state remains.

### Constraints that do and do not protect

- UNIQUE (tenant_id, member_id) and UNIQUE (tenant_id, user_id) on account links protect against duplicate link claims under concurrency.
- UNIQUE (tenant_id, user_id) on memberships protects against duplicate membership rows for one user/tenant, but does not prevent two users being provisioned for the same member before the account-link constraint arbitrates.
- The composite member/tenant FK protects tenant/member pairing, but no cross-table FK/trigger/RPC ensures an active member-role membership for every account link.
- No user-defined triggers were found on either target table, and no deployed routine writer was found by the live routine-source scan.

### Test evidence and remaining work

Several plausible colocated test paths were queried directly and returned NOT_FOUND. This is not proof that the repository has no tests; the repository-wide source/test inventory remains incomplete because code search was not indexed for these identifiers. No test suite, build, or load/concurrency test was executed in this review.

Required tests before implementation sign-off:
1. Parallel same-member/different-user link attempts: exactly one link persists.
2. Parallel same-user/different-member link attempts: exactly one link persists.
3. Membership role/status changes between authorization check and link write.
4. Parallel provisioning for one member with different emails, including unique-link loser.
5. Inject failures after Auth create, membership insert, and link insert; assert every compensation result and durable reconciliation state.
6. Retry the same idempotency key and ensure the same operation result without duplicate Auth/membership/link records.
7. Manager permission revocation during provisioning and cross-tenant negative cases.

Recommended direction remains a durable provisioning saga with idempotency, explicit operation states, verified compensation, and reconciliation; plus a narrowly scoped transactional database write boundary for membership/link consistency. Do not remove current uniqueness constraints. No code or database change is authorized by this assessment.

No tests or load tests were run. No live writes, Auth mutations, grants, RLS changes, or deployments were performed.


## Tenant membership lifecycle and live security-alignment gap — 2026-11-29

This review examined the membership table definition, the relevant lifecycle/API routes, the source migration that defines membership protections, and the live Supabase catalog/migration ledger. All live database inspection was read-only; no membership rows or personal data were selected.

### Application lifecycle write-path review

Reviewed:
- `app/api/tenancy/route.ts`
- `app/api/sports/member-accounts/route.ts`
- `app/api/sports/member-accounts/provision/route.ts`
- `app/api/sports/members/route.ts`
- `app/api/sports/member-self-service/route.ts`
- `lib/tenancy/resolve-tenant.ts`
- `lib/tenancy/permissions.ts`

Findings:
- `GET /api/tenancy` reads only active memberships and active tenants; it does not change membership state.
- `POST /api/sports/member-accounts/provision` is the identified application route that inserts a new active `member` membership. It does not implement reactivation of an existing `left` or `suspended` row.
- The existing-account link route reads active `member` memberships but writes only `sports_member_accounts`.
- Member creation and member self-service renewal requests write to other tables; the inspected handlers do not update tenant-membership role/status.
- No dedicated application API for suspend, leave, role change, reinstate, or membership-history review was identified in these inspected paths. This is a scoped source review, not proof that no external or untracked writer exists.

### Live membership schema and constraints

Read-only live catalog results for `public.sports_tenant_memberships`:
- Columns: `id`, `tenant_id`, `user_id`, `role`, `status`, `created_at` only.
- Unique `(tenant_id, user_id)` means a user can have only one membership row per tenant, regardless of whether its status is `invited`, `active`, `suspended`, or `left`.
- The live role CHECK includes `owner`, `admin`, `referee`, `coach`, `staff`, and `member`.
- The live status CHECK includes `invited`, `active`, `suspended`, and `left`.
- There is no `updated_at`, status-change timestamp, actor, reason, or lifecycle-version column.
- No separate membership history/audit table was found in the live `public` or `private` schemas.
- No user-defined trigger was found on the live membership table.
- The only live RLS policy returned for this table is authenticated SELECT of the caller's own row. The `authenticated` role has SELECT table privilege only. The `service_role` has broad INSERT/UPDATE/DELETE privileges and bypasses RLS.

### Important source-versus-live discrepancy

The branch contains `supabase/migrations/20261119120000_sports_tenant_security_alignment.sql`. Its source defines:
- a trigger preventing changes to membership `tenant_id` and `user_id`;
- a trigger preventing removal/demotion/suspension of the last active tenant owner;
- tenant-scoped authenticated SELECT/INSERT/UPDATE/DELETE policies for owner/admin membership management, with owner-only restrictions for owner membership changes.

However, the live `supabase_migrations.schema_migrations` ledger contains `20261117090249` and `20261128051545`, but **does not contain `20261119120000`**. Consistently, the live catalog has none of the membership triggers or management policies described by that source migration. The protections in that migration must therefore be treated as branch-source intent, not deployed database controls.

This is a P1 deployment-alignment/security gap for privileged membership lifecycle operations. Do not assume the last-active-owner guard or identity immutability is active in production. The broad `service_role` grant makes the trusted server/database writer boundary especially important.

### Safe lifecycle and reactivation design

1. Preserve the existing unique `(tenant_id,user_id)` constraint. Never delete/reinsert a historical membership merely to bypass it.
2. Reactivation, if approved by the tenant's policy, should update the existing row in place through a narrowly scoped transactional operation. It must validate the actor's current tenant role at write time, the target tenant/user, allowed prior state, target role, and the invariant that a tenant retains at least one active owner.
3. Define an explicit transition matrix before implementation. At minimum, distinguish invitation acceptance, voluntary leave, administrative suspension, reinstatement, and role change; do not let a generic status update silently perform several of these actions.
4. Add an append-only membership event history with tenant, membership ID, prior/new role and status, actor, timestamp, reason, and request/correlation ID. Keep current state in the membership row and use the event log for audit; avoid relying on `created_at` as lifecycle history.
5. Enforce tenant/user identity immutability and last-active-owner protection in the database, not only in UI/API checks. Reconcile the source migration with the live migration ledger and all deployed writers before any rollout.
6. Add tests for every allowed/denied transition, stale authorization, concurrent owner removal, reactivation of `left` and `suspended` rows, cross-tenant attempts, and audit-event atomicity.
7. Before applying any migration, review restore compatibility and the full deployed writer inventory. No live DDL/DML/ACL/policy change is authorized by this assessment.

### Verification limits

This step inspected route source and live catalog metadata only. No membership data, user identity, email, phone, or other personal row value was read. No test suite, build, migration replay, live write, Auth mutation, merge, or deployment was performed.
