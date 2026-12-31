BEGIN;

-- The base branch already creates the private image bucket and its storage policies.
-- This migration only grants owner/admin access to edit announcement content.
DROP POLICY IF EXISTS sports_public_announcements_manager_update
  ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_update
ON public.sports_public_announcements FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1
  FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND t.status = 'active'
    AND m.role IN ('owner', 'admin')
))
WITH CHECK (EXISTS (
  SELECT 1
  FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND t.status = 'active'
    AND m.role IN ('owner', 'admin')
));

GRANT UPDATE (title, summary, body, category, starts_at, expires_at, updated_at)
  ON public.sports_public_announcements TO authenticated;

COMMIT;
