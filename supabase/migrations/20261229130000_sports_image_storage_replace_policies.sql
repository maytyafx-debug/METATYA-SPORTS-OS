-- Enable safe replacement of existing event-gallery and result image objects.
-- Keep both buckets private and constrain accepted image formats and sizes.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('sports-event-gallery', 'sports-event-gallery', false, 8388608,
   ARRAY['image/jpeg','image/png','image/webp','image/avif']),
  ('sports-result-images', 'sports-result-images', false, 5242880,
   ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_event_gallery_manager_update ON storage.objects;
CREATE POLICY sports_event_gallery_manager_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'sports-event-gallery'
  AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
  AND split_part(name, '/', 2) ~* '^[0-9a-f-]{36}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_events e
    WHERE e.id = split_part(name, '/', 2)::uuid
      AND e.tenant_id = split_part(name, '/', 1)::uuid
  )
)
WITH CHECK (
  bucket_id = 'sports-event-gallery'
  AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
  AND split_part(name, '/', 2) ~* '^[0-9a-f-]{36}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = split_part(name, '/', 1)::uuid
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_events e
    WHERE e.id = split_part(name, '/', 2)::uuid
      AND e.tenant_id = split_part(name, '/', 1)::uuid
  )
);

DROP POLICY IF EXISTS sports_result_images_manager_update ON storage.objects;
CREATE POLICY sports_result_images_manager_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'sports-result-images'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1 FROM public.sports_results r
      JOIN public.sports_tenant_memberships m ON m.tenant_id = r.tenant_id
      WHERE r.tenant_id = ((storage.foldername(name))[1])::uuid
        AND r.id = ((storage.foldername(name))[2])::uuid
        AND r.status = 'active'
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
)
WITH CHECK (
  bucket_id = 'sports-result-images'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1 FROM public.sports_results r
      JOIN public.sports_tenant_memberships m ON m.tenant_id = r.tenant_id
      WHERE r.tenant_id = ((storage.foldername(name))[1])::uuid
        AND r.id = ((storage.foldername(name))[2])::uuid
        AND r.status = 'active'
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

COMMIT;
