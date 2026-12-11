-- Rebuild the exact already-applied production shape in this disposable replay DB.
-- The repository's historical 20261210170000 migration describes a different table.
-- This fixture is test-only; it never runs against the linked Production project.

DROP TABLE IF EXISTS public.sports_tenant_modules CASCADE;

CREATE TABLE public.sports_tenant_modules (
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  module_key text NOT NULL CHECK (module_key ~ '^[a-z][a-z0-9-]{0,79}$'),
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, module_key)
);

CREATE INDEX sports_tenant_modules_tenant_enabled_idx
  ON public.sports_tenant_modules (tenant_id, enabled);

ALTER TABLE public.sports_tenant_modules ENABLE ROW LEVEL SECURITY;

CREATE POLICY sports_tenant_modules_select_member
  ON public.sports_tenant_modules FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships membership
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
  ));

CREATE POLICY sports_tenant_modules_insert_admin
  ON public.sports_tenant_modules FOR INSERT TO authenticated
  WITH CHECK (updated_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships membership
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND membership.role IN ('owner', 'admin')
  ));

CREATE POLICY sports_tenant_modules_update_admin
  ON public.sports_tenant_modules FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships membership
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND membership.role IN ('owner', 'admin')
  ))
  WITH CHECK (updated_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships membership
    WHERE membership.tenant_id = sports_tenant_modules.tenant_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
      AND membership.role IN ('owner', 'admin')
  ));

REVOKE ALL ON public.sports_tenant_modules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_tenant_modules TO authenticated;
