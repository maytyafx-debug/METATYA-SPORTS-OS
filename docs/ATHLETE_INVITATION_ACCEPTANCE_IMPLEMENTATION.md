# Athlete invitation acceptance and membership activation

Status: implementation added on `feat/member-invitation-activation-v1`; not deployed or runtime-verified.
Scope: tenant-scoped acceptance of manager-issued athlete invitations.

## Flow
1. An owner/admin provisions an invitation for an existing active athlete record.
2. The invitation redirect points to `/portal/accept-invitation` with the tenant ID. The server uses the configured `SPORTS_PORTAL_BASE_URL` origin; production requires HTTPS.
3. The page accepts a `token_hash` with `type=invite` and calls `verifyOtp`; it also supports the standard Supabase post-verification session fragment. The invitation template should pass the token hash directly to the page: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=invite`.
4. The server independently resolves the authenticated user from the server session and requires `email_confirmed_at`.
5. The server verifies the tenant is active, the same user has a `member/invited` membership, and the same tenant has a link from that user to an active athlete record.
6. Only then does it transition that exact membership from `invited` to `active`. Repeated acceptance is idempotent when the correct link and active membership already exist.

## Security boundaries
- Tenant ID is validated and used only as a scope; it does not grant access.
- User ID is always derived from the verified server session.
- User-editable metadata is not used for authorization.
- The endpoint does not accept a role, status, member ID, password, or claimed email-verification flag from the browser.
- Existing memberships in other states and conflicting account links are not overwritten.
- No Auth user or membership is hard-deleted during failure handling.
- Responses are private and non-cacheable.

## Required Supabase and runtime configuration
- Set `SPORTS_PORTAL_BASE_URL` to the canonical public portal origin (HTTPS in production).
- Add the exact `/portal/accept-invitation` URL pattern to Supabase Auth Redirect URLs for the deployed origin.
- In the **Invite user** email template, use `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=invite` in the invitation link. If using `{{ .ConfirmationURL }}`, verify that it returns to the portal page with a usable authenticated session.
- Configure `NEXT_PUBLIC_SUPABASE_URL` and the public publishable/anon key for the browser/server session client.
- Configure `SUPABASE_SERVICE_ROLE_KEY` only as a server-side runtime secret. Never expose it through a `NEXT_PUBLIC_` variable or client bundle.
- Confirm the Auth email/OTP expiry and redirect allow-list in the intended environment before sending invitations.

## Verification and release gates
- The contract test is included in `npm run test:security` and therefore in `npm test`; it still must be executed by a functioning CI runner or an authorized local environment.
- Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` against the exact PR head.
- Exercise invitation delivery, expired/used token rejection, wrong-tenant rejection, unverified-email rejection, conflicting-link rejection, idempotent acceptance, and successful portal access in a disposable tenant with synthetic records.
- Confirm the deployed Netlify site uses this canonical repository/branch and has the required runtime variables. The previously inspected Production site was connected to a different repository/branch and lacked the required server-side secret; that must be rechecked before release.
- The prior read-only audit found no active athlete records or linked accounts in tenant `ilam-sports-board`; the code change does not create or import production member records.
- No production migration or database write is required by this implementation. No live user has been invited or activated by this work.

## Current status
Code and documentation are present on the Draft PR branch. No CI run was returned for the recorded head, no test/typecheck/build result is verified, and no deployment or end-to-end invitation has been completed. Do not treat this feature as production-ready until every release gate above is evidenced.
