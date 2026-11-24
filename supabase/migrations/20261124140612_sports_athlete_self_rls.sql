-- Per-athlete self-service visibility. Members can read only their own linked
-- member profile, result rows, and the event metadata for those results.
-- Existing operational visibility for owner/admin/referee is preserved.
BEGIN;

DROP POLICY IF EXISTS sports_members_select_admin_referee ON public.sports_members;
DROP POLICY IF EXISTS sports_members_select_tenant ON public.sports_members;
CREATE POLICY sports_members_select_admin_referee
ON public.sports_members FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_members.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin', 'referee')
  )
  OR EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships member_membership
      ON member_membership.tenant_id = a.tenant_id
     AND member_membership.user_id = a.user_id
    WHERE a.tenant_id = sports_members.tenant_id
      AND a.member_id = sports_members.id
      AND a.user_id = (SELECT auth.uid())
      AND member_membership.status = 'active'
      AND member_membership.role = 'member'
  )
);

DROP POLICY IF EXISTS sports_results_select_admin_referee ON public.sports_results;
DROP POLICY IF EXISTS sports_results_select_tenant ON public.sports_results;
CREATE POLICY sports_results_select_admin_referee
ON public.sports_results FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_results.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin', 'referee')
  )
  OR EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships member_membership
      ON member_membership.tenant_id = a.tenant_id
     AND member_membership.user_id = a.user_id
    WHERE a.tenant_id = sports_results.tenant_id
      AND a.member_id = sports_results.member_id
      AND a.user_id = (SELECT auth.uid())
      AND member_membership.status = 'active'
      AND member_membership.role = 'member'
  )
);

DROP POLICY IF EXISTS sports_events_select_admin_referee ON public.sports_events;
DROP POLICY IF EXISTS sports_events_select_tenant ON public.sports_events;
CREATE POLICY sports_events_select_admin_referee
ON public.sports_events FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_events.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin', 'referee')
  )
  OR EXISTS (
    SELECT 1
    FROM public.sports_results r
    JOIN public.sports_member_accounts a
      ON a.tenant_id = r.tenant_id
     AND a.member_id = r.member_id
     AND a.user_id = (SELECT auth.uid())
    JOIN public.sports_tenant_memberships member_membership
      ON member_membership.tenant_id = a.tenant_id
     AND member_membership.user_id = a.user_id
    WHERE r.tenant_id = sports_events.tenant_id
      AND r.event_id = sports_events.id
      AND member_membership.status = 'active'
      AND member_membership.role = 'member'
  )
);

COMMIT;
