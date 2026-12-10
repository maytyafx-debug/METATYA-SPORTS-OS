-- Separate central platform capabilities from sport-specific tenant modules.
-- Existing sports_tenant_modules rows are intentionally preserved and untouched.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_tenant_core_capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  capability_key text NOT NULL CHECK (capability_key IN (
    'identity-access', 'organization', 'tenant-boundaries', 'security-audit',
    'workflow', 'data-core', 'files-documents', 'notifications',
    'api-integrations', 'analytics', 'public-portal', 'user-services',
    'subscription', 'configuration', 'sports-directory'
  )),
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_tenant_core_capabilities_tenant_key UNIQUE (tenant_id, capability_key)
);

CREATE INDEX IF NOT EXISTS sports_tenant_core_capabilities_tenant_enabled_idx
  ON public.sports_tenant_core_capabilities (tenant_id, enabled, capability_key);

ALTER TABLE public.sports_tenant_core_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_tenant_core_capabilities FORCE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.sports_tenant_core_capabilities FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.sports_tenant_core_capabilities TO authenticated;

DROP POLICY IF EXISTS sports_core_caps_select_member ON public.sports_tenant_core_capabilities;
CREATE POLICY sports_core_caps_select_member
ON public.sports_tenant_core_capabilities FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships membership
    JOIN public.sports_tenants tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_core_capabilities.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active' AND tenant.status = 'active'
  )
);

DROP POLICY IF EXISTS sports_core_caps_insert_admin ON public.sports_tenant_core_capabilities;
CREATE POLICY sports_core_caps_insert_admin
ON public.sports_tenant_core_capabilities FOR INSERT TO authenticated
WITH CHECK (
  enabled = false AND updated_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships membership
    JOIN public.sports_tenants tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_core_capabilities.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active' AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

DROP POLICY IF EXISTS sports_core_caps_update_admin ON public.sports_tenant_core_capabilities;
CREATE POLICY sports_core_caps_update_admin
ON public.sports_tenant_core_capabilities FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships membership
    JOIN public.sports_tenants tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_core_capabilities.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active' AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
)
WITH CHECK (
  updated_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships membership
    JOIN public.sports_tenants tenant ON tenant.id = membership.tenant_id
    WHERE membership.tenant_id = sports_tenant_core_capabilities.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active' AND tenant.status = 'active'
      AND membership.role IN ('owner', 'admin')
  )
);

CREATE OR REPLACE FUNCTION public.sports_tenant_core_capabilities_set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sports_tenant_core_capabilities_set_updated_at() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sports_tenant_core_capabilities_updated_at ON public.sports_tenant_core_capabilities;
CREATE TRIGGER sports_tenant_core_capabilities_updated_at
BEFORE UPDATE ON public.sports_tenant_core_capabilities
FOR EACH ROW EXECUTE FUNCTION public.sports_tenant_core_capabilities_set_updated_at();

COMMIT;
