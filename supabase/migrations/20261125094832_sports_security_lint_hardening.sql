BEGIN;
REVOKE ALL ON FUNCTION private.prevent_tenant_hierarchy_cycle() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.audit_public_facility_inquiry_decision() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.validate_sports_facility_timezone() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.audit_sports_facility_block() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.touch_sports_facility_block() FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA private TO anon,authenticated;

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.sports_honors h JOIN public.sports_tenants t ON t.id=h.tenant_id
  WHERE h.id=p_honor_id AND t.status='active' AND h.is_public=true
   AND (h.recipient_display IS NULL OR h.consent_status='approved')
   AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
 );
$$;
CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor_image(p_path text)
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
CREATE OR REPLACE FUNCTION private.is_active_sports_tenant(p_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
 SELECT EXISTS(SELECT 1 FROM public.sports_tenants t WHERE t.id=p_tenant_id AND t.status='active');
$$;
REVOKE ALL ON FUNCTION private.can_read_public_sports_honor(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_read_public_sports_honor_image(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_active_sports_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.can_read_public_sports_honor(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_public_sports_honor_image(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION private.is_active_sports_tenant(uuid) TO anon,authenticated;

DROP POLICY IF EXISTS sports_honors_public_select ON public.sports_honors;
CREATE POLICY sports_honors_public_select ON public.sports_honors
 FOR SELECT TO anon USING(private.can_read_public_sports_honor(id));
DROP POLICY IF EXISTS sports_hall_of_fame_public_select ON public.sports_hall_of_fame;
CREATE POLICY sports_hall_of_fame_public_select ON public.sports_hall_of_fame
 FOR SELECT TO anon USING(
  status='approved' AND consent_status='approved'
  AND (NOT minor_subject OR guardian_consent_confirmed)
  AND private.is_active_sports_tenant(tenant_id)
);
DROP POLICY IF EXISTS sports_honors_media_public_select ON storage.objects;
CREATE POLICY sports_honors_media_public_select ON storage.objects
 FOR SELECT TO anon,authenticated USING(
  bucket_id='sports-honors' AND private.can_read_public_sports_honor_image(name)
);

DROP FUNCTION IF EXISTS public.can_read_public_sports_honor(uuid);
DROP FUNCTION IF EXISTS public.can_read_public_sports_honor_image(text);
DROP FUNCTION IF EXISTS public.is_active_sports_tenant(uuid);

REVOKE ALL ON FUNCTION public.prevent_sports_facility_booking_overlap() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.prevent_sports_facility_block_overlap() FROM PUBLIC,anon,authenticated;

DROP POLICY IF EXISTS sports_facilities_manage_admin ON public.sports_facilities;
CREATE POLICY sports_facilities_insert_admin ON public.sports_facilities FOR INSERT TO authenticated WITH CHECK(EXISTS(
 SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.tenant_id=sports_facilities.tenant_id AND m.user_id=(SELECT auth.uid())
 AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
));
CREATE POLICY sports_facilities_update_admin ON public.sports_facilities FOR UPDATE TO authenticated
USING(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.tenant_id=sports_facilities.tenant_id AND m.user_id=(SELECT auth.uid())
 AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')))
WITH CHECK(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.tenant_id=sports_facilities.tenant_id AND m.user_id=(SELECT auth.uid())
 AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')));

DROP POLICY IF EXISTS sports_federation_directory_manage_admin ON public.sports_federation_directory;
CREATE POLICY sports_federation_directory_insert_admin ON public.sports_federation_directory FOR INSERT TO authenticated WITH CHECK(EXISTS(
 SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
));
CREATE POLICY sports_federation_directory_update_admin ON public.sports_federation_directory FOR UPDATE TO authenticated
USING(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')))
WITH CHECK(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id
 WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')));

DROP POLICY IF EXISTS sports_facility_block_audit_service_role_select ON public.sports_facility_block_audit;
CREATE POLICY sports_facility_block_audit_service_role_select ON public.sports_facility_block_audit
 FOR SELECT TO service_role USING(true);
DROP POLICY IF EXISTS sports_public_facility_inquiry_decisions_service_role_select ON public.sports_public_facility_inquiry_decisions;
CREATE POLICY sports_public_facility_inquiry_decisions_service_role_select ON public.sports_public_facility_inquiry_decisions
 FOR SELECT TO service_role USING(true);
COMMIT;
