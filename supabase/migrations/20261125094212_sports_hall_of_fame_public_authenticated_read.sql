DROP POLICY IF EXISTS sports_hall_of_fame_public_select ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_public_select ON public.sports_hall_of_fame
 FOR SELECT TO anon,authenticated USING(
  status='approved' AND consent_status='approved'
  AND (NOT minor_subject OR guardian_consent_confirmed)
  AND EXISTS(SELECT 1 FROM public.sports_tenants t WHERE t.id=sports_hall_of_fame.tenant_id AND t.status='active')
);
