-- Restore the manager write path for public announcements.
-- The existing INSERT policy is retained; this migration adds the missing table
-- privileges and row-level UPDATE/DELETE policies without changing existing rows.

GRANT INSERT ON TABLE public.sports_public_announcements TO authenticated;

GRANT UPDATE (
  title,
  summary,
  body,
  category,
  starts_at,
  expires_at,
  is_public,
  published_at,
  published_by
) ON TABLE public.sports_public_announcements TO authenticated;

GRANT DELETE ON TABLE public.sports_public_announcements TO authenticated;

DROP POLICY IF EXISTS sports_public_announcements_manager_update
  ON public.sports_public_announcements;

CREATE POLICY sports_public_announcements_manager_update
ON public.sports_public_announcements
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS m
    JOIN public.sports_tenants AS t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_public_announcements.tenant_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND t.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS m
    JOIN public.sports_tenants AS t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_public_announcements.tenant_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND t.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);

DROP POLICY IF EXISTS sports_public_announcements_manager_delete
  ON public.sports_public_announcements;

CREATE POLICY sports_public_announcements_manager_delete
ON public.sports_public_announcements
FOR DELETE
TO authenticated
USING (
  is_public = false
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships AS m
    JOIN public.sports_tenants AS t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_public_announcements.tenant_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND t.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);
