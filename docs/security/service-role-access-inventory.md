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
