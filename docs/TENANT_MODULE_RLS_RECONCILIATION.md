# Tenant Module Registry RLS Reconciliation

## Scope
This change is based on the original applied migration `20261202095331_sports_tenant_module_controls`
recovered from the Supabase migration ledger and a read-only inspection of the live schema.

The reconciliation is intentionally policy-only. It does not recreate or reshape
`public.sports_tenant_modules`.

## Preserved production contract
- Primary key: `(tenant_id, module_key)`.
- `updated_by` remains the audit actor column.
- Existing generic module-key check remains unchanged.
- RLS remains enabled; FORCE RLS is not introduced.
- Authenticated grants remain SELECT, INSERT, UPDATE only.
- No DELETE policy or DELETE grant is added.
- Existing rows and enabled flags are not updated.
- Missing module rows remain disabled by the application's fail-closed behavior.

## Policy changes proposed
- SELECT requires an active membership and an active tenant.
- INSERT requires an active owner/admin membership, active tenant,
  `updated_by = auth.uid()`, and `enabled = false`.
- UPDATE requires an active owner/admin membership and active tenant for both
  the old row and resulting row, with `updated_by = auth.uid()`.

The API's existing two-step behavior remains compatible: it seeds a missing row
as disabled with the current user in `updated_by`, then performs the requested
update.

## Explicit non-goals
- No module activation.
- No tenant or membership changes.
- No table/column/constraint/index/primary-key changes.
- No grant expansion, DELETE capability, or FORCE RLS.
- No production migration, deploy, environment, or secret changes.

## Validation boundary
The companion SQL assertion file checks the resulting catalog contract only.
Behavioral RLS checks must run against a disposable Supabase project with
separate owner/admin, ordinary-member, inactive-member, and inactive-tenant
fixtures. Do not run fixture-based tests against production.

Passing repository CI or migration replay does not prove that a live authenticated
request succeeds. Production application remains a separate approval step.
