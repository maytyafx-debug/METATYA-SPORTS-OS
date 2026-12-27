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

COMMIT;
