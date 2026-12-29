-- Complete the canonical result form schema and private result-image storage.
-- Forward-only and additive: existing result rows and publication state are preserved.
BEGIN;

ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS category_label text,
  ADD COLUMN IF NOT EXISTS result_image_path text;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.sports_results'::regclass
      AND conname = 'sports_results_category_label_length_check'
  ) THEN
    ALTER TABLE public.sports_results
      ADD CONSTRAINT sports_results_category_label_length_check
      CHECK (category_label IS NULL OR char_length(category_label) <= 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.sports_results'::regclass
      AND conname = 'sports_results_result_image_path_check'
  ) THEN
    ALTER TABLE public.sports_results
      ADD CONSTRAINT sports_results_result_image_path_check
      CHECK (
        result_image_path IS NULL
        OR result_image_path LIKE tenant_id::text || '/' || id::text || '/%'
      );
  END IF;
END;
$constraints$;

GRANT SELECT (category_label, result_image_path)
  ON public.sports_results TO authenticated;
GRANT UPDATE (result_image_path)
  ON public.sports_results TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sports-result-images',
  'sports-result-images',
  false,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_result_images_manager_select ON storage.objects;
CREATE POLICY sports_result_images_manager_select
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'sports-result-images'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1
      FROM public.sports_results r
      JOIN public.sports_tenant_memberships m ON m.tenant_id = r.tenant_id
      WHERE r.tenant_id = ((storage.foldername(name))[1])::uuid
        AND r.id = ((storage.foldername(name))[2])::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_result_images_manager_insert ON storage.objects;
CREATE POLICY sports_result_images_manager_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'sports-result-images'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1
      FROM public.sports_results r
      JOIN public.sports_tenant_memberships m ON m.tenant_id = r.tenant_id
      WHERE r.tenant_id = ((storage.foldername(name))[1])::uuid
        AND r.id = ((storage.foldername(name))[2])::uuid
        AND r.status = 'active'
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

DROP POLICY IF EXISTS sports_result_images_manager_delete ON storage.objects;
CREATE POLICY sports_result_images_manager_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'sports-result-images'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN EXISTS (
      SELECT 1
      FROM public.sports_results r
      JOIN public.sports_tenant_memberships m ON m.tenant_id = r.tenant_id
      WHERE r.tenant_id = ((storage.foldername(name))[1])::uuid
        AND r.id = ((storage.foldername(name))[2])::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('owner','admin')
    )
    ELSE false
  END
);

COMMIT;
