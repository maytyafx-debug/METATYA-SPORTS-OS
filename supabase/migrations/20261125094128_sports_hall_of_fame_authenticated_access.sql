-- Manager operations use authenticated tenant-scoped RLS; public reads expose only approved fields.
BEGIN;

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sports_hall_of_fame_image_tenant_path_check') THEN
  ALTER TABLE public.sports_hall_of_fame ADD CONSTRAINT sports_hall_of_fame_image_tenant_path_check
   CHECK(image_url IS NULL OR image_url ~ ('^'||tenant_id::text||'/hall-of-fame/[A-Za-z0-9-]+\.(jpg|png|webp|avif)$'));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sports_hall_of_fame_document_tenant_path_check') THEN
  ALTER TABLE public.sports_hall_of_fame ADD CONSTRAINT sports_hall_of_fame_document_tenant_path_check
   CHECK(document_url IS NULL OR document_url ~ ('^'||tenant_id::text||'/hall-of-fame/[A-Za-z0-9-]+\.(pdf|jpg|png)$'));
 END IF;
END $$;

DROP POLICY IF EXISTS sports_hall_of_fame_public_select ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_public_select ON public.sports_hall_of_fame
 FOR SELECT TO anon USING(
  status='approved' AND consent_status='approved'
  AND (NOT minor_subject OR guardian_consent_confirmed)
  AND EXISTS(SELECT 1 FROM public.sports_tenants t WHERE t.id=sports_hall_of_fame.tenant_id AND t.status='active')
);
DROP POLICY IF EXISTS sports_hall_of_fame_manager_select ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_manager_select ON public.sports_hall_of_fame
 FOR SELECT TO authenticated USING(EXISTS(
  SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_hall_of_fame.tenant_id AND m.user_id=(SELECT auth.uid())
   AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
));
DROP POLICY IF EXISTS sports_hall_of_fame_manager_insert ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_manager_insert ON public.sports_hall_of_fame
 FOR INSERT TO authenticated WITH CHECK(
  created_by=(SELECT auth.uid()) AND EXISTS(
   SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
   WHERE m.tenant_id=sports_hall_of_fame.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
  )
);
DROP POLICY IF EXISTS sports_hall_of_fame_manager_update ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_manager_update ON public.sports_hall_of_fame
 FOR UPDATE TO authenticated USING(EXISTS(
  SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_hall_of_fame.tenant_id AND m.user_id=(SELECT auth.uid())
   AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
 )) WITH CHECK(EXISTS(
  SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_hall_of_fame.tenant_id AND m.user_id=(SELECT auth.uid())
   AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
 ));

REVOKE ALL ON public.sports_hall_of_fame FROM PUBLIC,anon,authenticated;
GRANT SELECT(id,tenant_id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,achievement_date,created_at)
 ON public.sports_hall_of_fame TO anon;
GRANT SELECT(id,tenant_id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,achievement_date,
 consent_status,minor_subject,guardian_consent_confirmed,document_url,created_by,approved_by,approved_at,created_at,updated_at)
 ON public.sports_hall_of_fame TO authenticated;
GRANT INSERT(tenant_id,athlete_name,display_title,discipline_name,image_url,biography,medal_type,achievement_date,
 document_url,consent_status,minor_subject,guardian_consent_confirmed,status,created_by)
 ON public.sports_hall_of_fame TO authenticated;
GRANT UPDATE(status,approved_by,approved_at) ON public.sports_hall_of_fame TO authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.sports_honors h JOIN public.sports_tenants t ON t.id=h.tenant_id
  WHERE h.image_path=p_path AND t.status='active' AND h.is_public=true
   AND (h.recipient_display IS NULL OR h.consent_status='approved')
   AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
 ) OR EXISTS(
  SELECT 1 FROM public.sports_hall_of_fame h JOIN public.sports_tenants t ON t.id=h.tenant_id
  WHERE h.image_url=p_path AND t.status='active' AND h.status='approved'
   AND h.consent_status='approved' AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
 );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon,authenticated;
COMMIT;
