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
      AND policyname = 'sports_event_media_manager_select' AND cmd = 'SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media'
      AND policyname = 'sports_event_media_manager_insert' AND cmd = 'INSERT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media'
      AND policyname = 'sports_event_media_manager_update' AND cmd = 'UPDATE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media'
      AND policyname = 'sports_event_media_manager_delete' AND cmd = 'DELETE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media'
      AND policyname = 'sports_event_media_public_select' AND cmd = 'SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_manager_select' AND cmd = 'SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_manager_insert' AND cmd = 'INSERT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_manager_update' AND cmd = 'UPDATE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_manager_delete' AND cmd = 'DELETE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_event_gallery_public_select' AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'gallery manager or public access policies are incomplete';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'storage.objects'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'storage.objects RLS is not enabled in the integration environment';
  END IF;

  IF to_regclass('public.sports_event_media_history') IS NULL THEN
    RAISE EXCEPTION 'append-only gallery media audit table is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.sports_event_media_history'::regclass
      AND relrowsecurity AND relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'gallery media audit RLS is not enabled and forced';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.sports_event_media'::regclass
      AND tgname = 'sports_event_media_history_capture' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.sports_event_media_history'::regclass
      AND tgname = 'sports_event_media_history_immutable' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'gallery media audit capture or immutability trigger is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media_history'
      AND policyname = 'sports_event_media_history_manager_select' AND cmd = 'SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sports_event_media_history'
      AND policyname = 'sports_event_media_history_trigger_insert'
      AND cmd = 'INSERT' AND 'postgres' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'gallery audit manager-read or trigger-only append policies are missing';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.sports_event_media_history', 'SELECT')
     OR has_table_privilege('authenticated', 'public.sports_event_media_history', 'INSERT')
     OR has_table_privilege('authenticated', 'public.sports_event_media_history', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.sports_event_media_history', 'DELETE')
     OR has_table_privilege('anon', 'public.sports_event_media_history', 'SELECT') THEN
    RAISE EXCEPTION 'gallery audit table grants are too broad or incomplete';
  END IF;
END;
$$;
