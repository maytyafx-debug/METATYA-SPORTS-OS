BEGIN;

ALTER TABLE public.sports_public_announcements
  ADD COLUMN IF NOT EXISTS image_path text;

ALTER TABLE public.sports_public_announcements
  DROP CONSTRAINT IF EXISTS sports_public_announcements_image_path_check;
ALTER TABLE public.sports_public_announcements
  ADD CONSTRAINT sports_public_announcements_image_path_check
  CHECK (image_path IS NULL OR (
    length(image_path) <= 500
    AND image_path !~ '(^|/)\.\.(/|$)'
    AND image_path LIKE tenant_id::text || '/' || id::text || '/%'
  ));

DROP POLICY IF EXISTS sports_public_announcements_manager_update
  ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_update
ON public.sports_public_announcements FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND t.status = 'active'
    AND m.role IN ('owner','admin')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND t.status = 'active'
    AND m.role IN ('owner','admin')
));

GRANT UPDATE (title, summary, body, category, starts_at, expires_at, image_path, updated_at)
  ON public.sports_public_announcements TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-announcement-images', 'sports-announcement-images', false, 5242880,
        ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT (id) DO UPDATE
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/avif'];

DROP POLICY IF EXISTS sports_announcement_images_manager_select ON storage.objects;
CREATE POLICY sports_announcement_images_manager_select ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'sports-announcement-images'
  AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id AND t.status = 'active'
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_announcement_images_manager_insert ON storage.objects;
CREATE POLICY sports_announcement_images_manager_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'sports-announcement-images'
  AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id AND t.status = 'active'
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_public_announcements a
    WHERE a.id = split_part(name, '/', 2)::uuid
      AND a.tenant_id = split_part(name, '/', 1)::uuid
  )
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'sports-announcement-images'
  AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id AND t.status = 'active'
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_full(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, body text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.id, a.title, a.summary, a.body, a.category,
         a.starts_at, a.published_at, a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_full(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_full(text)
  TO anon, authenticated;


DROP POLICY IF EXISTS sports_announcement_images_public_select ON storage.objects;
CREATE POLICY sports_announcement_images_public_select ON storage.objects
FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_public_announcements a
    JOIN public.sports_tenants t ON t.id = a.tenant_id
    WHERE a.image_path = name
      AND a.tenant_id::text = split_part(name, '/', 1)
      AND a.id::text = split_part(name, '/', 2)
      AND a.is_public = true
      AND a.published_at IS NOT NULL
      AND (a.starts_at IS NULL OR a.starts_at <= now())
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND t.status = 'active'
  )
);


CREATE OR REPLACE FUNCTION public.get_public_sports_announcement_detail_v2(
  p_tenant_slug text,
  p_announcement_id uuid
)
RETURNS TABLE (
  id uuid, title text, summary text, body text, category text,
  starts_at timestamptz, expires_at timestamptz, published_at timestamptz,
  image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $announcement_detail$
  SELECT a.id, a.title, a.summary, a.body, a.category,
         a.starts_at, a.expires_at, a.published_at, a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.id = p_announcement_id
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  LIMIT 1;
$announcement_detail$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcement_detail_v2(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcement_detail_v2(text, uuid)
  TO anon, authenticated;

COMMIT;

  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id AND t.status = 'active'
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_public_announcements a
    WHERE a.id = split_part(name, '/', 2)::uuid
      AND a.tenant_id = split_part(name, '/', 1)::uuid
  )
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'sports-announcement-images'
  AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id AND t.status = 'active'
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_full(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, body text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.id, a.title, a.summary, a.body, a.category,
         a.starts_at, a.published_at, a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_full(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_full(text)
  TO anon, authenticated;


DROP POLICY IF EXISTS sports_announcement_images_public_select ON storage.objects;
CREATE POLICY sports_announcement_images_public_select ON storage.objects
FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_public_announcements a
    JOIN public.sports_tenants t ON t.id = a.tenant_id
    WHERE a.image_path = name
      AND a.tenant_id::text = split_part(name, '/', 1)
      AND a.id::text = split_part(name, '/', 2)
      AND a.is_public = true
      AND a.published_at IS NOT NULL
      AND (a.starts_at IS NULL OR a.starts_at <= now())
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND t.status = 'active'
  )
);


CREATE OR REPLACE FUNCTION public.get_public_sports_announcement_detail_v2(
  p_tenant_slug text,
  p_announcement_id uuid
)
RETURNS TABLE (
  id uuid, title text, summary text, body text, category text,
  starts_at timestamptz, expires_at timestamptz, published_at timestamptz,
  image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $announcement_detail$
  SELECT a.id, a.title, a.summary, a.body, a.category,
         a.starts_at, a.expires_at, a.published_at, a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.id = p_announcement_id
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  LIMIT 1;
$announcement_detail$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcement_detail_v2(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcement_detail_v2(text, uuid)
  TO anon, authenticated;

COMMIT;
