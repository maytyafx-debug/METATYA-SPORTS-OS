-- Consent-gated public athlete directory.
-- Only active, identity-verified and activated members with current signed public_name consent are listed.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_sports_member_directory(p_tenant_slug text)
RETURNS TABLE(display_name text, sport_type text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT
    m.full_name::text,
    NULLIF(trim(coalesce(m.sport_type,'')), '')::text
  FROM public.sports_members m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND m.status='active'
    AND m.identity_review_status='verified'
    AND m.membership_activated_at IS NOT NULL
    AND m.merged_into_member_id IS NULL
    AND public.has_active_member_media_consent(m.tenant_id,m.id,'public_name')
  ORDER BY m.full_name
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_member_directory(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_member_directory(text) TO anon,authenticated;

-- One manager-scoped lookup for the private county column avoids per-member RPC fan-out.
CREATE OR REPLACE FUNCTION public.list_sports_member_private_counties(p_tenant_id uuid)
RETURNS TABLE(member_id uuid, county text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $county$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id
      AND tm.user_id=auth.uid()
      AND tm.status='active'
      AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  RETURN QUERY
  SELECT m.id, p.county::text
  FROM public.sports_members m
  LEFT JOIN public.sports_member_private p ON p.member_id=m.id
  WHERE m.tenant_id=p_tenant_id
    AND m.merged_into_member_id IS NULL
  ORDER BY m.full_name;
END;
$county$;

REVOKE ALL ON FUNCTION public.list_sports_member_private_counties(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_sports_member_private_counties(uuid) TO authenticated;

COMMIT;
