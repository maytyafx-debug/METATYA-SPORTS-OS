-- Permit tenant owners/admins to enumerate active member account IDs for controlled linking.
-- Application migration only; do not apply to a live database without explicit approval.
BEGIN;

CREATE POLICY sports_tenant_memberships_select_admin_members
ON public.sports_tenant_memberships FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships admin_membership
    WHERE admin_membership.tenant_id = sports_tenant_memberships.tenant_id
      AND admin_membership.user_id = (SELECT auth.uid())
      AND admin_membership.status = 'active'
      AND admin_membership.role IN ('owner', 'admin')
  )
);

COMMIT;
