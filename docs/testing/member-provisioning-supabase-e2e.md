# Member provisioning Supabase E2E

This workflow runs only against the Supabase stack started inside its GitHub Actions runner.
It does not read Netlify environment variables and does not connect to the Ilam Supabase project.

## Covered scenarios

1. A tenant owner can call the member invitation API and complete the provisioning operation.
2. A coach role receives HTTP 403 and cannot start a provisioning operation.
3. Reusing the same idempotency key returns the existing operation and does not create a second Auth identity.
4. A deliberately interrupted operation (Auth invitation and tenant membership created, member link not yet written) is completed through the recovery API.
5. An invited member can sign in and accept the invitation.
6. Invitation acceptance activates only the tenant membership; the sports member record remains inactive until its separate manager review.
7. The member can sign out, sign in again, and repeat invitation acceptance without duplicate side effects.
8. Authenticated client roles cannot execute service-role-only provisioning RPCs directly.

## Isolation

The workflow starts a fresh local Supabase PostgreSQL and Auth stack, replays the repository migrations,
and uses synthetic tenant/member/user fixtures. The test data is discarded when the runner stops.
The historical migration bridge and pre-security seed are test-only inputs already used by the migration replay workflow.

## CI execution

The workflow is triggered on pushes to `test/pr144-member-provisioning-supabase-e2e` and pull requests targeting the PR144 branch or the release branch. It uses only the ephemeral local Supabase stack and synthetic identities created through GoTrue.
