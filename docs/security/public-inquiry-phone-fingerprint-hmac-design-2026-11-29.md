# Public inquiry phone-fingerprint HMAC migration design — 2026-11-29

**Status:** design-only. No secret was created or read, no function or table was changed, and no production data was queried or modified for this document.

**Finding:** F-2 in `docs/security/security-definer-function-review-2026-11-29.md`.

## 1. Exact source findings

Two public intake SECURITY DEFINER functions currently use unkeyed MD5 fingerprints:

| Intake path | Stored column | Current normalization before MD5 | Rate limit |
|---|---|---|---|
| General public inquiry: `public.submit_sports_public_inquiry(...)` | `sports_public_inquiries.phone_fingerprint` | Converts Persian/Arabic digits to ASCII; strips characters except digits and plus; hashes tenant UUID + phone | 3 per tenant/phone in 24 hours; returns NULL when exceeded |
| Public facility inquiry: `public.submit_public_sports_facility_inquiry(...)` | `sports_public_facility_inquiries.contact_fingerprint` | Removes whitespace only; hashes tenant UUID + colon + phone | 3 per tenant/phone in 24 hours; raises SQLSTATE 54000 when exceeded |

The paths have different input canonicalization and different rate-limit responses. Do not unify or silently change either API contract as part of the cryptographic replacement.

The intake routes call these database RPCs. Therefore a server-only HMAC in a Next.js route would not protect the RPCs from direct PostgREST callers while the anon EXECUTE grants remain. The keyed operation must be enforced at the trusted database boundary, or the public RPC contract must be deliberately moved behind a trusted server endpoint in a separately reviewed change.

## 2. Recommended design

Use PostgreSQL `pgcrypto.hmac()` with a high-entropy secret stored in Supabase Vault (or an equivalently protected server-side secret store), never in a migration literal, repository file, client bundle, ordinary table readable by API roles, or logs.

Suggested logical construction:

- Canonicalize each phone using that intake path's existing rules first. A future normalization change requires its own compatibility decision.
- Include a domain separator identifying the intake path and a stable tenant identifier in the HMAC message.
- Compute HMAC-SHA-256 and store a fixed, versioned representation such as `hmac-sha256:v2:<hex>`.
- Keep the general-inquiry and facility-inquiry domains distinct, so a fingerprint from one table cannot be correlated with the other merely by matching values.
- Use a key version identifier. The database helper must fail closed if the active key is missing, malformed, or unavailable; it must never fall back to MD5 or accept an unkeyed digest.
- Restrict Vault secret read access to the narrowly scoped SECURITY DEFINER helper. Fix its `search_path`, schema-qualify objects, and do not grant API roles direct Vault access.

Vault availability, extension availability, ownership, and exact access semantics must be confirmed in an isolated PostgreSQL 17/Supabase-compatible replay before selecting concrete SQL. No Vault secret currently exists by virtue of this design.

## 3. Safe transition without a phone-number backfill

The current 24-hour rate-limit window allows a bounded compatibility transition without rewriting historical fingerprints:

1. Provision a fresh random HMAC key as a server-side secret, with a key-version label. Do not reuse any key previously generated in a failed configuration attempt.
2. Deploy the database helper and replace both intake functions atomically in one reviewed migration. Every new accepted inquiry writes only the versioned HMAC fingerprint.
3. For the rate-limit lookup during the transition, calculate both:
   - the legacy MD5 value using the exact legacy normalization and input format for that intake path; and
   - the active HMAC value.
   Count matching rows for either value within the existing 24-hour window. This preserves the existing limit for rows written immediately before cutover while new inserts use HMAC only.
4. Keep legacy MD5 compatibility for at least 24 hours plus an operational clock-skew/deployment margin after the last old writer is proven retired. Because the RPC is replaced transactionally, confirm there are no old database instances or alternate writers before starting this retirement clock.
5. Remove the legacy MD5 comparison in a later migration only after the compatibility window has elapsed and the count of recent legacy rows is zero. Do not expose phone values to perform this check; use aggregate counts only.
6. Historical MD5 values older than the rate-limit window do not need a phone-based backfill for rate-limit correctness. Retain or purge them only under a separately approved data-retention policy. Do not reconstruct or export phone lists for migration.

A dual-key rotation (current + previous HMAC keys) is a separate lifecycle from the MD5 cutover. During a key rotation, the helper must compute current and previous HMAC fingerprints for lookup while writing only the current version. Retire the previous key only after the maximum rate-limit lookback and any approved operational overlap have elapsed. Never rotate by silently changing the key while leaving recent rows unreadable to the limiter.

## 4. Concurrency and rate-limit invariants

- Preserve the transaction-scoped advisory lock so concurrent requests for the same tenant and canonical phone cannot race past the threshold.
- Derive the lock input from the keyed fingerprint (or another non-PII stable lock token); do not use raw phone data in lock labels, diagnostics, or logs.
- Preserve the existing tenant scope and 24-hour window.
- Preserve each intake path's existing response semantics unless a separately versioned API change is approved.
- Ensure the fingerprint index supports the versioned equality lookup. If dual-read requires multiple values, test the query plan and index behavior under realistic row counts.
- Avoid returning fingerprint values from any public RPC or route response.

## 5. PostgreSQL 17 test plan

Add isolated tests before implementation:

1. HMAC-SHA-256 known-answer vector matches the expected result.
2. Same tenant, same canonical phone, same intake domain yields the same digest.
3. Different tenants yield different digests for the same phone.
4. Different intake domains yield different digests for the same tenant and phone.
5. Different phone numbers yield different digests; tests must not log real or production phone values.
6. Persian/Arabic digit conversion and separator behavior remain identical to the current general-inquiry path.
7. Facility path whitespace behavior remains identical to its current implementation until separately changed.
8. Missing, malformed, or inaccessible active key causes a fail-closed error and does not insert a row.
9. During transition, a recent legacy MD5 row counts toward the same three-per-24-hour limit.
10. A new HMAC row counts toward the same limit; the fourth request is rejected using the path's existing response behavior.
11. Rows outside the 24-hour window do not count.
12. Concurrent submissions cannot exceed the threshold.
13. Rotation reads both active and previous HMAC versions but writes only the active version.
14. API roles cannot read Vault secrets or invoke internal key-management helpers directly.
15. Direct anon RPC invocation receives the same rate limit as the application route.
16. No plaintext phone, key, or raw HMAC secret appears in SQL errors, logs, or public responses.

Run the full historical migration replay on PostgreSQL 17 and all existing public-inquiry/facility assertions. Also test both direct PostgREST RPC access and the Next.js route path; route-only tests are insufficient.

## 6. Release gates

- Confirm Supabase Vault is available and its access model works in the target project.
- Confirm exact phone canonicalization and legacy MD5 formats from the deployed function definitions, not only repository source.
- Inventory all direct RPC callers and confirm no alternate writer bypasses the migration.
- Approve key generation, storage, access, rotation, backup, and incident-revocation ownership.
- Prove the migration and rollback/recovery sequence on an isolated PostgreSQL 17 environment.
- Confirm the live database has the expected function definitions and table/index state before any production migration.
- Keep all production writes blocked until backup/recovery evidence, secret provisioning, CI replay, and explicit rollout authorization are complete.

## 7. Non-goals

This change does not encrypt the contact_phone columns, remove existing inquiry access, alter consent/guardian validation, change the rate limit, change phone-number normalization, or make old fingerprints anonymous. HMAC reduces offline guessing of the fingerprint but does not replace access controls, retention limits, or encryption of contact data.

**Safety boundary:** this is a proposal only. No live SQL, secret-store write, application change, deploy, merge, or branch rewrite was performed.


## Live source and secret-access verification — 2026-11-29

Read-only checks were performed against the active Supabase project. No secret values, phone values, or inquiry payloads were selected.

### Exact live RPC chain

The deployed definitions match the source migration's two MD5 constructions and retain their distinct behavior:

- `public.submit_sports_public_inquiry(...)` is the general intake implementation. Its deployed normalization converts Persian/Arabic digits to ASCII and strips non-digits except `+`; it computes `md5(tenant_uuid || ':' || normalized_phone)`. The advisory lock is derived from the fingerprint. The 24-hour threshold returns `NULL`.
- `public.submit_sports_public_inquiry_with_catalogue(...)` is the application route's actual RPC. It validates/canonicalizes the sport catalogue selection, then delegates to `submit_sports_public_inquiry(...)`; it does not calculate a separate fingerprint.
- `public.submit_public_sports_facility_inquiry(...)` is the facility intake implementation. It removes whitespace only before MD5, preserves its separate advisory-lock construction, and raises SQLSTATE `54000` at the 24-hour threshold.

All three deployed functions are owned by `postgres`. Live privilege checks confirm `anon`, `authenticated`, and `service_role` currently have EXECUTE on all three. Thus the catalogue wrapper is also a direct public RPC surface; protecting only the Next.js route would not protect the underlying general intake.

### Crypto and Vault prerequisites

Read-only catalog checks confirm:

- `pgcrypto` 1.3 is installed in schema `extensions`; `extensions.hmac(bytea,bytea,text)` and its text overload resolve.
- `supabase_vault` 0.3.1 is installed; `vault.secrets` and `vault.decrypted_secrets` exist.
- `postgres` can read `vault.decrypted_secrets`, while `anon` and `authenticated` cannot.
- **Important least-privilege gap:** `service_role` currently also has SELECT on `vault.decrypted_secrets`. Any service-role credential therefore has database permission to read decrypted Vault secrets. Do not place the HMAC key in Vault until this existing grant and any service-role Vault consumers are reviewed and a least-privilege access design is approved. Do not revoke the grant as part of this read-only review.

Supabase's current Vault documentation warns that access to `vault.decrypted_secrets` exposes decrypted secret values and requires careful privilege protection: https://supabase.com/docs/guides/database/vault

### Aggregate-only fingerprint inventory

A count-only query returned:

| Table | Total rows | Rows in last 24h | Rows matching 32-hex legacy MD5 shape |
|---|---:|---:|---:|
| `sports_public_inquiries` | 3 | 0 | 3 |
| `sports_public_facility_inquiries` | 0 | 0 | 0 |

No fingerprint values or contact fields were read. These counts are a point-in-time snapshot only; they do not establish that no old writer can submit another legacy row before cutover. The transition clock must still start only after the database function replacement is deployed and old writers are proven retired.

### Updated implementation blockers

1. Resolve the broad `service_role` Vault SELECT grant and confirm whether any existing integration depends on it. No privilege changes are authorized by this review.
2. Select a secret access pattern for a `postgres`-owned SECURITY DEFINER helper that does not grant Vault read access to API roles. If that cannot be achieved safely, evaluate moving public intake behind a trusted server endpoint and revoking direct anon execution in a separately reviewed contract change.
3. Preserve the actual call chain: update the base `submit_sports_public_inquiry` implementation and test both direct anon invocation of the catalogue wrapper and the facility RPC.
4. Preserve the distinct canonicalization, advisory-lock behavior, and rate-limit response semantics exactly.
5. No HMAC key exists or was created in this review. No secret name, secret value, phone, or fingerprint value was queried or exposed.

**Status:** live RPC definitions, execution grants, extension availability, Vault view privileges, and aggregate legacy-row counts verified read-only. No migration, secret-store write, privilege change, application change, merge, or deployment occurred.


### Vault grant provenance follow-up

A second read-only catalog check confirms that the SELECT privileges on both `vault.decrypted_secrets` and `vault.secrets` are explicit ACL entries granted to `service_role` by `supabase_admin`; the objects are owned by `supabase_admin`. This is not merely an inferred privilege inherited from the earlier boolean check.

A scan of installed SQL function definitions found no non-Vault application function that references either Vault relation. The only matches were Vault's own `create_secret` and `update_secret` routines. This does not rule out external SQL clients or dynamic SQL, but it means no in-database application consumer was found in the catalog scan.

**Disposition:** treat the `service_role` Vault grant as a platform-provisioned broad privilege requiring a separate access review, not as an application grant to revoke casually. The HMAC design remains blocked on an approved least-privilege secret access pattern. No ACL was changed.


### Least-privilege architecture follow-up — 2026-11-29

A further read-only inspection examined role attributes/memberships, RLS mode and policies, table ACLs, rate-limit indexes, and triggers for both intake tables.

#### Additional live evidence

- `service_role` has `BYPASSRLS` and is a member of the `authenticator` role path; `postgres` is also recorded as a member of `service_role` with admin option. Do not use `service_role` as the owner of the HMAC helper: it is not a least-privilege execution identity.
- `sports_public_inquiries` is owned by `postgres`, has RLS enabled but not FORCE RLS, and grants `authenticated` SELECT only (plus owner and `service_role` table privileges). Its current policies cover authenticated manager SELECT/UPDATE; no INSERT policy was found.
- `sports_public_facility_inquiries` is owned by `postgres`, has both RLS and FORCE RLS, and grants `authenticated` SELECT only (plus owner and `service_role` table privileges). Its current policies cover authenticated manager SELECT/UPDATE; no INSERT policy was found.
- Both tables have a tenant/fingerprint/created-at rate-limit index, so the proposed versioned fingerprint equality lookup has a matching index shape. This is not a query-plan or load-test result.
- The facility table has an AFTER UPDATE audit trigger invoking `private.audit_public_facility_inquiry_decision()`. No INSERT trigger was found on either intake table in this inspection.
- No role-specific INSERT/SELECT policy currently exists for a dedicated HMAC helper identity. A `NOLOGIN` helper role without `BYPASSRLS` therefore cannot simply replace `postgres` as function owner: it would need narrowly scoped table grants and role-targeted RLS policies that preserve tenant validation, rate-limit reads, and insert checks on both tables, including the facility table's FORCE RLS behavior.

#### Architecture options and disposition

| Option | Security and compatibility assessment | Disposition |
|---|---|---|
| `service_role`-owned HMAC helper reading Vault | `service_role` has `BYPASSRLS` and explicit Vault SELECT privileges. This compounds broad privileges and is not least privilege. | Reject as the target design. |
| Dedicated `NOLOGIN` helper role + role-targeted RLS + narrowly callable Vault getter | Technically possible in principle, but requires carefully constrained INSERT/SELECT policies for both intake tables, FORCE RLS proof, and a secret getter that exposes only the intended key. Granting the helper role direct SELECT on `vault.decrypted_secrets` would expose every decrypted Vault secret to that role, so that shortcut is not acceptable. Existing explicit `service_role` Vault SELECT remains an independent exposure even if the new helper is isolated. | Keep as a research alternative only; no DDL or ACL change. |
| Trusted server endpoint + server-side secret outside Vault | Removes direct public RPC dependence on database-side HMAC, provided the endpoint owns canonicalization/rate limiting and all direct anon/authenticated EXECUTE paths are removed or safely gated in the same contract migration. A server environment secret avoids adding this HMAC key to the broadly readable Vault view. Requires a confirmed deployment secret-write path; the previously observed Netlify 403 means this is not currently provisioned. | Preferred direction, conditional on verified secret provisioning and an atomic, tested RPC cutover. |
| Keep direct public RPC and place key in Vault | `service_role` can currently read decrypted Vault secrets directly; a compromised service-role credential could read the HMAC key. | Blocked until the platform Vault ACL model is separately resolved and approved. |

#### Required design controls for the preferred direction

1. The public route must become the sole trusted intake boundary for both general and facility inquiry paths. Preserve each path's exact normalization, consent/guardian checks, tenant/facility validation, advisory-lock serialization, 24-hour window, threshold, and response semantics.
2. The general path must cover the actual route chain `submit_sports_public_inquiry_with_catalogue` → `submit_sports_public_inquiry`. The facility route remains a separate flow. No route-only patch is sufficient while a direct database RPC remains callable by `anon`.
3. The cutover must atomically prevent direct public execution of the fingerprinting base functions and catalogue wrapper, while ensuring the trusted server path still has only the minimum required database permissions. Review authenticated direct callers as well as anon callers; do not assume the wrapper is the only external client.
4. Prefer a narrowly scoped server database operation that does not require exposing a general `service_role` credential to the browser. Do not put a service-role key or HMAC secret in any `NEXT_PUBLIC_` variable, client bundle, logs, or repository.
5. Keep the current MD5 compatibility read for at least the existing 24-hour rate-limit window plus a verified deployment margin after all old writers are retired. New writes must be HMAC-only. Retire legacy comparison only after aggregate-only checks prove no recent legacy rows remain.
6. Prove rollback behavior, rate-limit concurrency, and direct PostgREST denial in an isolated PostgreSQL 17/Supabase-compatible environment before any production change.

#### Current conclusion

The live ACL/RLS evidence makes the simple Vault-backed `NOLOGIN` role proposal materially more complex than it first appeared. The preferred path is now a trusted server boundary with an external server-side secret, but it remains blocked by the unverified deployment secret-provisioning path and by the need to inventory every direct RPC consumer. Do not create a Vault key, grant a role access to all decrypted Vault secrets, add RLS policies, revoke RPC grants, or alter production data as part of this design step.

All evidence above is read-only. No production SQL writes, secret writes, ACL changes, policy changes, application changes, merge, or deployment occurred.


### Dedicated-role and trusted-endpoint architecture assessment — 2026-11-29

A further read-only review examined the live intake-table RLS configuration, policies, and relevant PostgreSQL role attributes. No row contents were selected.

#### Live table and role facts

| Table | RLS | FORCE RLS | Current policy shape |
|---|---:|---:|---|
| `public.sports_public_inquiries` | enabled | **disabled** | Authenticated tenant owner/admin SELECT and UPDATE policies; no dedicated intake-helper policy |
| `public.sports_public_facility_inquiries` | enabled | **enabled** | Authenticated tenant owner/admin/staff SELECT and UPDATE policies; no dedicated intake-helper policy |
| `public.sports_public_facility_inquiry_decisions` | enabled | enabled | Service-role SELECT policy only |

Both intake tables are owned by `postgres`. The application roles `anon` and `authenticated` have no direct INSERT grant on either intake table. The `service_role` has INSERT and SELECT grants and has `BYPASSRLS`; `postgres` also has `BYPASSRLS`. Neither `anon` nor `authenticated` has `BYPASSRLS`. No inquiry-related sequence was found by the read-only name scan.

The existing table policies are designed for management reads/updates, not a separate non-login intake-helper role. A new helper owner cannot simply inherit the current policy behavior. In particular, FORCE RLS on the facility inquiry table means an ordinary non-owner, non-BYPASSRLS helper role would be subject to RLS; the current manager and service-role policies do not authorize that helper role. The general inquiry table does not FORCE RLS, but a non-owner helper still does not become the table owner and should not be assumed to bypass RLS.

#### Option comparison

**Option A — Vault reader role with NOLOGIN, owning only a private HMAC helper**

- A dedicated NOLOGIN role could own a private SECURITY DEFINER helper and receive only the Vault schema/view privileges needed to read a selected secret. API roles would receive no EXECUTE on that helper. The public intake functions, still owned by their existing trusted owner, would call the helper and receive only a digest.
- This isolates the HMAC helper from the broader intake-table write path and avoids giving the helper role inquiry-table privileges.
- However, a NOLOGIN role is not automatically a Vault least-privilege boundary: SELECT on `vault.decrypted_secrets` is relation-wide unless a separately proven narrower access mechanism is available. The helper's fixed secret-name filter and non-executable API boundary reduce exposure, but the role would still technically be able to read the view's other rows if its privileges were misused.
- Most importantly, this option **does not solve the existing explicit SELECT grant for `service_role` on `vault.decrypted_secrets` and `vault.secrets`**. If the HMAC key is stored in Vault while that broad service-role grant remains, a service-role credential retains database permission to read it. This option is therefore blocked until the platform-provisioned grant is resolved or an approved exception explicitly accepts the exposure.
- Do not give the helper role table INSERT/SELECT privileges on inquiry tables unless a separate, narrowly scoped RLS/policy design is proven. The current policies do not authorize it, and adding broad tenant-wide SELECT policy would be an unjustified expansion.

**Option B — Keep the HMAC helper owned by postgres and read Vault directly**

- This is the simplest database call chain and avoids introducing a new RLS-constrained role for the inquiry tables.
- It does not meet the current least-privilege objective while the service-role Vault grants remain: the HMAC key would be readable by the service-role database role as well as postgres.
- Do not select this option merely because the current postgres-owned RPCs already work.

**Option C — Move HMAC calculation to a trusted server endpoint; database accepts only server-computed fingerprint**

- Keep the HMAC key in a server-side environment secret, not Vault, and calculate the keyed digest only in the trusted server runtime. Never return the digest or key to the browser.
- Change the intake database contract so the public RPC no longer accepts a raw phone and computes an unkeyed digest. The trusted server submits the versioned digest to a narrowly granted database RPC; direct anon execution of the old raw-phone intake functions must be removed in the same reviewed cutover, after every caller has been inventoried.
- The application route currently uses `submit_sports_public_inquiry_with_catalogue(...)`, which delegates to `submit_sports_public_inquiry(...)`. Both wrapper and base function must be considered. The facility route/function is a separate path. A route-only change is insufficient while any old direct anon RPC remains executable.
- The database must continue to own the atomic rate-limit check, advisory lock, 24-hour window, tenant validation, consent/guardian checks, and existing response semantics. Only fingerprint computation moves to the trusted server. A service-role-only RPC is one possible boundary, but its grants, argument validation, tenant binding, and server-client usage require explicit review; do not assume service_role bypass makes the design safe by itself.
- The HMAC secret is then not stored in Vault, so the existing service_role Vault SELECT grant does not expose this particular key. The platform-wide Vault grant remains a separate security finding and should still be tracked.
- This option changes the public RPC contract and must be coordinated with the actual route callsites and any external direct RPC consumers. It is not a drop-in application-only patch.

#### Current recommendation and gates

**Preferred direction for the next design iteration: Option C, subject to a complete caller inventory and a database RPC contract review.** It avoids placing a new HMAC secret in a Vault that service_role can currently read. This is a design preference, not implementation authorization.

Before drafting an implementation migration:
1. Search the complete target branch for every call to the three live RPCs, including generated clients, tests, scripts, and edge/server functions; identify any external consumers that cannot be found in repository search.
2. Verify whether the actual general inquiry and facility intake routes can safely compute HMAC server-side without exposing the key or digest to client code, logs, tracing, or error payloads.
3. Define the new server-to-database RPC signatures and grant matrix; explicitly prove that anon cannot invoke a raw-phone or caller-supplied-fingerprint bypass.
4. Preserve tenant resolution, catalogue validation, consent/guardian checks, canonicalization, advisory locking, 24-hour dual-read transition, and each path's existing response behavior.
5. Test the new route and direct database RPC as separate trust boundaries in isolated PostgreSQL 17/Supabase-compatible replay.
6. Keep the Vault service_role grant as a separate platform-level finding; do not revoke it without a full platform consumer review and explicit authorization.

**No implementation was performed:** no role, policy, grant, function, secret, migration, application file, or production data was changed. The queries above were catalog/ACL metadata reads only.


### Application call-chain trace — 2026-11-29

The following target-branch files were fetched and inspected at commit `edac6d37847efcb3b8f7c907a2e54c275eb51138`:

| Path | Observed behavior | HMAC cutover implication |
|---|---|---|
| `app/portal/registration-form.tsx` | Browser form POSTs to `/api/public/sports-inquiries`; it does not call Supabase RPC directly | Browser contract can remain stable if server route owns HMAC |
| `app/api/public/sports-inquiries/route.ts` | Uses `createSupabaseServerClient()` (publishable/anon key + cookies), normalizes phone, then calls `submit_sports_public_inquiry_with_catalogue` | This is the verified general-inquiry application caller. It currently sends the raw phone to the public RPC and does not compute HMAC |
| `supabase/migrations/20261125093149_sports_catalogue_public_submission_rpc.sql` | Catalogue wrapper validates the selected sport and delegates to `submit_sports_public_inquiry`; after insert it updates the selected catalogue ID | Both wrapper and base function must be migrated together; preserve canonical catalogue validation and update behavior |
| `app/api/public/sports-facilities/route.ts` | POST uses `createSupabaseServerClient()` and calls `submit_public_sports_facility_inquiry` with raw phone; GET separately calls public facility-list/availability RPCs | Facility intake is a second verified public caller; only the POST intake path needs HMAC contract work |
| `app/api/sports/public-inquiries/route.ts` | Authenticated management route reads inquiries and calls `review_sports_public_inquiry`; it does not submit public inquiries | Preserve as a management workflow; it is not an intake writer |
| `app/api/sports/public-facility-inquiries/route.ts` | Authenticated management route reads/updates facility inquiry rows; it does not call the public intake RPC | Preserve as a management workflow; it is not an intake writer |
| `lib/supabase/server.ts` | Server client uses `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or legacy anon key | Existing public intake routes execute with public API credentials, consistent with the live anon EXECUTE grants |
| `lib/supabase/admin.ts` | Existing server-only helper reads `SUPABASE_SERVICE_ROLE_KEY` and creates a non-persistent service-role client | A trusted route-to-database path is technically represented in the codebase, but actual environment provisioning and deployment are separate unverified gates |

The general form's current phone normalization in the route matches the deployed general-intake normalization. The facility route currently trims the input, while the database function removes whitespace before hashing; keep the database's existing facility canonicalization semantics in the compatibility design rather than silently substituting the general form's normalization.

#### Implications for Option C

The source trace supports a stable browser-facing design: keep both public form endpoints, calculate the path-specific HMAC only in the server route using a server-only environment secret, then call a new narrowly granted server-to-database RPC using the existing admin-client pattern. The database remains responsible for tenant/facility validation, catalogue binding where applicable, consent and guardian checks, advisory locking, dual-read rate limiting, inserts, and response semantics.

The database RPC must accept a versioned digest as a trusted server input, not a raw phone from anon. The old public raw-phone RPCs must lose anon/authenticated EXECUTE in the same reviewed cutover; otherwise callers can bypass the server HMAC path. Keep any server-to-database RPC EXECUTE grant restricted to the trusted server role, and ensure no client bundle can import or receive the admin client or HMAC key.

This source inspection confirms the listed in-repository route callsites only. It does **not** prove that no external PostgREST clients, scheduled integrations, scripts outside the repository, or other deployment consumers invoke the current public RPCs. A complete external-consumer confirmation remains a release gate. The existing server-role helper's presence also does not prove that the production service-role key or a new HMAC secret is currently configured in Netlify.

**No application code or environment variable was changed.** This is a static source trace only; no runtime tests, secret provisioning, deploy, or live database change occurred.


### Production server-secret readiness check — 2026-11-29

A read-only Netlify environment-variable inventory was performed against the **Primary** site `mtx-sportsos-7q4m9v` (site ID `6ac610fa-0350-4bf0-9938-5e4d1ac67aef`). The separate staging/other-account site was not queried or changed. Only variable names, scope, context, secret flags, and value presence were retained; values were not copied into this document.

The Primary site currently has four variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SPORTS_PUBLIC_TENANT_SLUG`

All four are configured with context `all` and scopes `builds`, `functions`, `post_processing`, and `runtime`; none is marked secret. No value is reproduced here.

The following variables are absent:
- `SUPABASE_SERVICE_ROLE_KEY`
- `SPORTS_PUBLIC_INQUIRY_HMAC_SECRET)
- `SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION`
- `SPORTS_MEMBER_PRIVATE_KEY_V1`

The HMAC variable name above is a proposed name for the trusted server-side design, not an existing setting. The absent service-role key is an additional readiness blocker for the proposed route-to-restricted-RPC approach if it uses the repository's existing `createSupabaseAdminClient()` helper. The public intake routes currently use the publishable/anon server client and can continue doing so only while the old public RPC contract remains in force.

#### Readiness consequences

1. Do not implement or deploy Option C on the assumption that a service-role key is available in the Primary Netlify production context; the read-only inventory says it is not configured there.
2. A future cutover must provision a valid service-role credential and a new high-entropy HMAC secret as separate secret variables, both limited to the `functions` scope and `production` context, after an approved deployment/configuration plan. Never place either in a `NEXT_PUBLIC_*` variable, browser bundle, repository, migration literal, or build scope unless a separately reviewed platform requirement proves it necessary.
3. Secret creation/configuration is not authorized by this inventory. No Netlify variable was created, updated, deleted, or redeployed.
4. Existing private-member encryption variables are also absent from this site. This is recorded as an environment readiness fact only; it does not authorize or perform a separate encryption cutover.

#### Consumer inventory boundary

The target-branch source trace confirms the two application intake paths and their exact RPC chain as documented above. GitHub's code-search endpoint returned zero indexed matches for the target repository/query, so it cannot be used as proof of a complete repository-wide callsite inventory for this non-default branch. The previously fetched route, form, helper, and migration files are direct evidence for those paths only. No claim is made that external PostgREST consumers, separately deployed functions, local scripts, or integrations have been exhaustively identified.

**Current disposition:** the architecture direction remains server-side HMAC + restricted server-to-database RPC, but implementation is blocked by (a) missing Primary-site service-role and HMAC secret variables, (b) incomplete external consumer inventory, and (c) the need to define and test the new restricted RPC contract. No environment values or secrets were exposed or changed.


#### Cross-check against the tracked server-role contract

The target-branch `.env.example` explicitly documents `SUPABASE_SERVICE_ROLE_KEY` as required for Hall of Fame manager/public APIs and athlete Auth provisioning, and limits it to server/Functions runtime scope. The tracked `docs/security/service-role-access-inventory.md` further documents existing server-role consumers, including member-account linking/provisioning and Hall of Fame management/upload routes.

Consequently, the missing Primary-site variable is not only a future HMAC cutover blocker. It is a production configuration discrepancy against the repository's existing server-role contract and may prevent those existing elevated routes from operating when invoked. This is a source/configuration finding; no live request was sent to those routes, so current user-visible failure is not asserted.

If the owner later provisions the existing service-role key, it must be a valid server-only secret in the Functions runtime scope and must not be exposed to builds or client bundles. The HMAC secret should be separately provisioned, also Functions-only and production-only. Do not combine them into one credential or place either in a public variable.

This finding should be tracked as an independent production readiness item. It does not authorize an environment-variable write or deployment.
