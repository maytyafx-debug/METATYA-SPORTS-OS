BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sports-honors',
  'sports-honors',
  true,
  8388608,
  ARRAY['image/jpeg','image/png','image/webp','image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_honors_media_manager_insert ON storage.objects;
CREATE POLICY sports_honors_media_manager_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'sports-honors'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
);

DROP POLICY IF EXISTS sports_honors_media_manager_delete ON storage.objects;
CREATE POLICY sports_honors_media_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'sports-honors'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = ((storage.foldername(name))[1])::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner','admin')
  )
);

COMMIT;

    THEN EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = ((storage.foldername(name))[1])::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_honors_media_manager_delete ON storage.objects;
CREATE POLICY sports_honors_media_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'sports-honors'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = ((storage.foldername(name))[1])::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner','admin')
  )
);

COMMIT;
