BEGIN;

-- Public article detail is deliberately separate from the compact public feed.
-- It returns the full body only for a currently published, in-window record
-- belonging to the configured active tenant.
CREATE OR REPLACE FUNCTION public.get_public_sports_announcement_detail(
  p_tenant_slug text,
  p_announcement_id uuid
)
RETURNS TABLE (
  id uuid,
  title text,
  summary text,
  body text,
  category text,
  starts_at timestamptz,
  expires_at timestamptz,
  published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    a.id,
    a.title,
    a.summary,
    a.body,
    a.category,
    a.starts_at,
    a.expires_at,
    a.published_at
  FROM public.sports_public_announcements AS a
  JOIN public.sports_tenants AS t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.id = p_announcement_id
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_announcement_detail(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcement_detail(text, uuid)
  TO anon, authenticated;

COMMIT;
