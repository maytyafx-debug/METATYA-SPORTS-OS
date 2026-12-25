-- Restore the tenant-scoped manager RPC required by /api/sports/member-accounts.
-- This migration restores the existing narrow contract; it does not broaden table grants.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_sports_member_link_candidates(p_tenant_id uuid)
RETURNS TABLE(user_id uuid, role text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT target.user_id, target.role
  FROM public.sports_tenant_memberships AS target
  WHERE target.tenant_id = p_tenant_id
    AND target.status = 'active'
    AND target.role = 'member'
    AND EXISTS (
      SELECT 1
      FROM public.sports_tenant_memberships AS manager
      WHERE manager.tenant_id = p_tenant_id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.status = 'active'
        AND manager.role IN ('owner', 'admin')
    )
  ORDER BY target.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.list_sports_member_link_candidates(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_sports_member_link_candidates(uuid)
  TO authenticated;

COMMIT;
