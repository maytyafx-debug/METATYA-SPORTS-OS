# Athlete invitation acceptance and membership activation

Status: implementation added on `feat/member-invitation-activation-v1`; not deployed.
Scope: tenant-scoped acceptance of manager-issued athlete invitations.

## Flow
1. An owner/admin provisions an invitation for an existing active athlete record.
2. The invitation redirect points to `/portal/accept-invitation` with the tenant ID.
3. The page accepts only Supabase invitation links carrying `type=invite` and a `token_hash`, then calls `verifyOtp`.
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

## Deployment and verification blockers
- This branch is based on the open Draft PR #37 head and is intentionally separate; PR #37 and PR #38 are not modified or merged.
- The Supabase project used in prior read-only checks has no active athlete records or linked accounts in tenant `ilam-sports-board`; code changes do not populate production data.
- The current Netlify Production deployment points to a different repository/branch, and required server-side secrets were previously found missing.
- Supabase redirect URL allow-list must include the deployed origin plus `/portal/accept-invitation` before live invitation testing.
- Run the new static contract test and full typecheck/build/CI; then exercise a real invitation in a disposable tenant before considering production rollout.
- No production migration or database write is required by this implementation. No live user was invited or activated.
