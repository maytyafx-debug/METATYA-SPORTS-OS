BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sports-honors',
  'sports-honors',
  false,
  8388608,
  ARRAY['image/jpeg','image/png','image/webp','image/avif','application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    WHERE h.image_path = p_path
      AND h.is_public = true
      AND (h.recipient_display IS NULL OR h.consent_status = 'approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon, authenticated;

DROP POLICY IF EXISTS sports_honors_media_manager_select ON storage.objects;
CREATE POLICY sports_honors_media_manager_select
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'sports-honors'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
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

DROP POLICY IF EXISTS sports_honors_media_public_select ON storage.objects;
CREATE POLICY sports_honors_media_public_select
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'sports-honors'
  AND public.can_read_public_sports_honor_image(name)
);

DROP POLICY IF EXISTS sports_honors_media_manager_insert ON storage.objects;
CREATE POLICY sports_honors_media_manager_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'sports-honors'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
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
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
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

COMMIT;
