BEGIN;
CREATE OR REPLACE FUNCTION public.is_active_sports_tenant(p_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
 SELECT EXISTS(SELECT 1 FROM public.sports_tenants t WHERE t.id=p_tenant_id AND t.status='active');
$$;
REVOKE ALL ON FUNCTION public.is_active_sports_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_sports_tenant(uuid) TO anon,authenticated;
DROP POLICY IF EXISTS sports_hall_of_fame_public_select ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_public_select ON public.sports_hall_of_fame
 FOR SELECT TO anon USING(
  status='approved' AND consent_status='approved'
  AND (NOT minor_subject OR guardian_consent_confirmed)
  AND public.is_active_sports_tenant(tenant_id)
);
COMMIT;
