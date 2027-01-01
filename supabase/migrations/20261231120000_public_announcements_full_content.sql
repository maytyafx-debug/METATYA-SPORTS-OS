-- Public news feed v3: include the complete article body and private image path.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v3(p_tenant_slug text)
RETURNS TABLE (
  id uuid,
  title text,
  summary text,
  body text,
  category text,
  starts_at timestamptz,
  published_at timestamptz,
  image_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.body,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v3(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v3(text) TO anon,authenticated;

COMMIT;
