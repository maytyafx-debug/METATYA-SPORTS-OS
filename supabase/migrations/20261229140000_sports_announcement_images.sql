-- Private image support for official news and announcements.
BEGIN;

ALTER TABLE public.sports_public_announcements
  ADD COLUMN IF NOT EXISTS image_path text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.sports_public_announcements'::regclass
      AND conname='sports_public_announcements_image_path_check'
  ) THEN
    ALTER TABLE public.sports_public_announcements
      ADD CONSTRAINT sports_public_announcements_image_path_check
      CHECK (image_path IS NULL OR image_path LIKE tenant_id::text || '/' || id::text || '/%');
  END IF;
END;
$$;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('sports-announcement-images','sports-announcement-images',false,8388608,
        ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT (id) DO UPDATE SET
  public=false,file_size_limit=EXCLUDED.file_size_limit,
  allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_announcement_images_manager_select ON storage.objects;
CREATE POLICY sports_announcement_images_manager_select
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND CASE
    WHEN split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1 FROM public.sports_public_announcements a
      JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id
      WHERE a.tenant_id=split_part(name,'/',1)::uuid
        AND a.id=split_part(name,'/',2)::uuid
        AND m.user_id=(SELECT auth.uid())
        AND m.status='active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_announcement_images_manager_insert ON storage.objects;
CREATE POLICY sports_announcement_images_manager_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='sports-announcement-images'
  AND CASE
    WHEN split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1 FROM public.sports_public_announcements a
      JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id
      WHERE a.tenant_id=split_part(name,'/',1)::uuid
        AND a.id=split_part(name,'/',2)::uuid
        AND m.user_id=(SELECT auth.uid())
        AND m.status='active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_announcement_images_manager_update ON storage.objects;
CREATE POLICY sports_announcement_images_manager_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND CASE
    WHEN split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
)
WITH CHECK (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

     AND split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
)
WITH CHECK (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

    THEN EXISTS (
      SELECT 1 FROM public.sports_public_announcements a
      JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id
      WHERE a.tenant_id::text=split_part(name,'/',1)
        AND a.id::text=split_part(name,'/',2)
        AND m.user_id=(SELECT auth.uid())
        AND m.status='active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
)
WITH CHECK (
  bucket_id='sports-announcement-images'
  AND CASE
    WHEN split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

     AND split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=split_part(name,'/',1)::uuid
      AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

    THEN EXISTS (
      SELECT 1 FROM public.sports_public_announcements a
      JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id
      WHERE a.tenant_id::text=split_part(name,'/',1)
        AND a.id::text=split_part(name,'/',2)
        AND m.user_id=(SELECT auth.uid())
        AND m.status='active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_announcement_images_manager_delete ON storage.objects;
CREATE POLICY sports_announcement_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='sports-announcement-images'
  AND CASE
    WHEN split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

     AND split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;

    THEN EXISTS (
      SELECT 1 FROM public.sports_public_announcements a
      JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id
      WHERE a.tenant_id::text=split_part(name,'/',1)
        AND a.id::text=split_part(name,'/',2)
        AND m.user_id=(SELECT auth.uid())
        AND m.status='active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz, image_path text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT a.id,a.title,a.summary,a.category,a.starts_at,a.published_at,a.image_path
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id=a.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND a.is_public=true
    AND (a.starts_at IS NULL OR a.starts_at<=now())
    AND (a.expires_at IS NULL OR a.expires_at>now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements_v2(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements_v2(text) TO anon,authenticated;

COMMIT;
