-- Least-privilege service-role boundary for member private data.
-- The application uses authenticated tenant-scoped RPCs for encrypted envelopes;
-- no API route requires direct service-role access to either private sidecar.
begin;

-- The two account-management routes need only these directory identifiers.
-- Remove broad table grants, then restore the narrow read contract.
revoke all privileges on table public.sports_members from service_role;
revoke all privileges (phone, birth_date)
  on table public.sports_members from service_role;
grant select (id, tenant_id, full_name)
  on table public.sports_members to service_role;

-- Member history contains organization activity metadata and must remain behind
-- authenticated tenant-scoped RLS. service_role bypasses RLS, so it receives
-- no direct table or column privileges on this relation.
revoke all privileges on table public.sports_member_history from service_role;
revoke all privileges
  (id, tenant_id, member_id, changed_by, change_type, old_data, new_data, created_at)
  on table public.sports_member_history from service_role;

-- Neither the encrypted sidecar nor its legacy plaintext predecessor is queried
-- directly by application routes. Access to encrypted envelopes remains through
-- SECURITY DEFINER RPCs which validate auth.uid() and active tenant membership.
revoke all privileges on table private.sports_member_private from service_role;
revoke all privileges
  (member_id, tenant_id, encrypted_payload, nonce, auth_tag,
   key_version, encryption_algorithm, created_at, updated_at)
  on table private.sports_member_private from service_role;

revoke all privileges on table public.sports_member_private from service_role;
revoke all privileges
  (member_id, tenant_id, phone, birth_date, created_at, updated_at)
  on table public.sports_member_private from service_role;

commit;
