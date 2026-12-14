-- Reconcile tenant module registry actor checks with the integration schema.
-- Forward-only: updated_by already exists on this branch; IF NOT EXISTS keeps replay safe.
BEGIN;

ALTER TABLE public.sports_tenant_modules
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS sports_tenant_modules_insert_admin ON public.sports_tenant_modules;
CREATE POLICY sports_tenant_modules_insert_admin
ON public.sports_tenant_modules
FOR INSERT TO authenticated
WITH CHECK (
  enabled = false
  AND updated_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS membership
    JOIN public.sports_tenants AS tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

DROP POLICY IF EXISTS sports_tenant_modules_update_admin ON public.sports_tenant_modules;
CREATE POLICY sports_tenant_modules_update_admin
ON public.sports_tenant_modules
FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS membership
    JOIN public.sports_tenants AS tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
)
WITH CHECK (
  updated_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS membership
    JOIN public.sports_tenants AS tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

COMMIT;
