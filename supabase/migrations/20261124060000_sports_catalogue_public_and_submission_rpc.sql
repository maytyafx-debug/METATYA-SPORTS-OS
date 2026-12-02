-- Expose the active sport catalogue safely to public forms and support
-- canonical sport references for public membership requests without breaking
-- the original free-text RPC signature.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_public_sports_catalogue()
RETURNS TABLE(id uuid,code text,name_fa text,name_en text,kind text,parent_id uuid,sort_order integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT c.id,c.code,c.name_fa,c.name_en,c.kind,c.parent_id,c.sort_order
 FROM public.sports_catalogue c
 WHERE c.status='active' AND c.kind='sport'
 ORDER BY c.sort_order,c.name_fa;
$$;
REVOKE ALL ON FUNCTION public.list_public_sports_catalogue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_sports_catalogue() TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.submit_sports_public_inquiry_with_catalogue(
 p_tenant_slug text,
 p_applicant_name text,
 p_sport_type text,
 p_city text,
 p_contact_phone text,
 p_is_minor boolean,
 p_guardian_name text,
 p_guardian_phone text,
 p_guardian_consent boolean,
 p_contact_consent boolean,
 p_sport_catalogue_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_sport_type text; v_id uuid; v_canonical_name text;
BEGIN
 v_sport_type:=trim(coalesce(p_sport_type,''));
 IF p_sport_catalogue_id IS NOT NULL THEN
  SELECT c.name_fa INTO v_canonical_name
  FROM public.sports_catalogue c
  WHERE c.id=p_sport_catalogue_id AND c.kind='sport' AND c.status='active';
  IF v_canonical_name IS NULL THEN
   RAISE EXCEPTION 'selected sport is not active in canonical catalogue' USING ERRCODE='22023';
  END IF;
  IF v_sport_type<>'' AND v_sport_type<>v_canonical_name THEN
   RAISE EXCEPTION 'sport label does not match canonical selection' USING ERRCODE='22023';
  END IF;
  v_sport_type:=v_canonical_name;
 END IF;
 v_id:=public.submit_sports_public_inquiry(
  p_tenant_slug,p_applicant_name,v_sport_type,p_city,p_contact_phone,
  p_is_minor,p_guardian_name,p_guardian_phone,p_guardian_consent,p_contact_consent
 );
 IF v_id IS NOT NULL AND p_sport_catalogue_id IS NOT NULL THEN
  UPDATE public.sports_public_inquiries
   SET sport_catalogue_id=p_sport_catalogue_id
   WHERE id=v_id AND sport_catalogue_id IS NULL;
 END IF;
 RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_sports_public_inquiry_with_catalogue(text,text,text,text,text,boolean,text,text,boolean,boolean,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_sports_public_inquiry_with_catalogue(text,text,text,text,text,boolean,text,text,boolean,boolean,uuid) TO anon,authenticated;

COMMIT;
