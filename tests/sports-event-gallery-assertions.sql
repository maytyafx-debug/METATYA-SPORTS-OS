DO $$
BEGIN
  IF to_regclass('public.sports_event_media') IS NULL THEN
    RAISE EXCEPTION 'sports_event_media table was not created';
  END IF;

  IF to_regprocedure('public.get_public_sports_event_gallery(text)') IS NULL THEN
    RAISE EXCEPTION 'public event gallery RPC was not created';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'sports-event-gallery' AND public = false
      AND file_size_limit = 8388608
  ) THEN
    RAISE EXCEPTION 'private sports-event-gallery bucket is missing or has unsafe settings';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.sports_event_media'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'gallery media RLS is not enabled';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_sports_event_gallery(text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_sports_event_gallery(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'public gallery RPC execute grants are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media'
      AND policyname = 'sports_event_media_public_select'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_public_select'
  ) THEN
    RAISE EXCEPTION 'gallery public read policies are missing';
  END IF;
END;
$$;
