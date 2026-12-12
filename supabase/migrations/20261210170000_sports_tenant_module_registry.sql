-- METATYA SPORTS OS: tenant-scoped module activation registry.
-- This migration creates configuration structure only. It does not enable modules,
-- create tenant records, or modify any existing operational data.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_tenant_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  module_key text NOT NULL CHECK (module_key IN (
    'identity-access',
    'organization',
    'tenant-boundaries',
    'security-audit',
    'workflow',
    'data-core',
    'files-documents',
    'notifications',
    'api-integrations',
    'analytics',
    'public-portal',
    'user-services',
    'subscription',
    'configuration',
    'sports-directory'
  )),
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, module_key)
);

CREATE INDEX IF NOT EXISTS sports_tenant_modules_tenant_enabled_idx
  ON public.sports_tenant_modules (tenant_id, enabled, module_key);

ALTER TABLE public.sports_tenant_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_tenant_modules FORCE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.sports_tenant_modules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sports_tenant_modules TO authenticated;

DROP POLICY IF EXISTS sports_tenant_modules_select_member ON public.sports_tenant_modules;
CREATE POLICY sports_tenant_modules_select_member
ON public.sports_tenant_modules
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS membership
    JOIN public.sports_tenants AS tenant
      ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
  )
);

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
    JOIN public.sports_tenants AS tenant
      ON tenant.id = membership.tenant_id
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
    JOIN public.sports_tenants AS tenant
      ON tenant.id = membership.tenant_id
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
    JOIN public.sports_tenants AS tenant
      ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

DROP POLICY IF EXISTS sports_tenant_modules_delete_admin ON public.sports_tenant_modules;
CREATE POLICY sports_tenant_modules_delete_admin
ON public.sports_tenant_modules
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS membership
    JOIN public.sports_tenants AS tenant
      ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

CREATE OR REPLACE FUNCTION public.sports_tenant_modules_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sports_tenant_modules_set_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_tenant_modules_updated_at ON public.sports_tenant_modules;
CREATE TRIGGER sports_tenant_modules_updated_at
BEFORE UPDATE ON public.sports_tenant_modules
FOR EACH ROW
EXECUTE FUNCTION public.sports_tenant_modules_set_updated_at();

COMMIT;
