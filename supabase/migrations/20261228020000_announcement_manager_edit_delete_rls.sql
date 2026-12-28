BEGIN;

-- Restore narrowly-scoped manager editing after the announcement hardening
-- migration revoked table-level UPDATE/DELETE. Publication fields remain
-- writable only through set_sports_announcement_publication().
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
    AND m.role IN ('owner','admin')
))
WITH CHECK (EXISTS (
  SELECT 1
  FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND t.status = 'active'
    AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_public_announcements_manager_delete
  ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_delete
ON public.sports_public_announcements FOR DELETE TO authenticated
USING (
  is_public = false
  AND published_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_public_announcements.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND t.status = 'active'
      AND m.role IN ('owner','admin')
  )
);

-- Column-level UPDATE prevents changing tenant ownership, author, or
-- publication state directly; publish/unpublish remains an audited RPC.
GRANT UPDATE (title, summary, body, category, starts_at, expires_at, updated_at)
  ON public.sports_public_announcements TO authenticated;
GRANT DELETE ON public.sports_public_announcements TO authenticated;

COMMIT;
