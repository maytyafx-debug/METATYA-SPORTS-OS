-- Per-athlete self-service visibility. Members can read only their own linked
-- member profile and result rows; operational roles retain their existing scope.
-- Additive policy replacement; no application data is changed.
BEGIN;

DROP POLICY IF EXISTS sports_members_select_tenant ON public.sports_members;
CREATE POLICY sports_members_select_tenant
ON public.sports_members FOR SELECT TO authenticated
USING (
  (SELECT private.has_active_tenant_role(
    tenant_id, ARRAY['owner','admin','referee','coach','staff']::text[]
  ))
  OR EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_members.tenant_id
      AND a.member_id = sports_members.id
      AND a.user_id = (SELECT auth.uid())
      AND (SELECT private.has_active_tenant_role(
        sports_members.tenant_id, ARRAY['member']::text[]
      ))
  )
);

DROP POLICY IF EXISTS sports_results_select_tenant ON public.sports_results;
CREATE POLICY sports_results_select_tenant
ON public.sports_results FOR SELECT TO authenticated
USING (
  (SELECT private.has_active_tenant_role(
    tenant_id, ARRAY['owner','admin','referee','coach','staff']::text[]
  ))
  OR EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_results.tenant_id
      AND a.member_id = sports_results.member_id
      AND a.user_id = (SELECT auth.uid())
      AND (SELECT private.has_active_tenant_role(
        sports_results.tenant_id, ARRAY['member']::text[]
      ))
  )
);

COMMIT;
