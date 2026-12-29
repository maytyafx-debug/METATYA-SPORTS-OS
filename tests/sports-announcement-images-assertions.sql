DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_public_announcements'
      AND column_name='image_path' AND data_type='text'
  ) THEN
    RAISE EXCEPTION 'announcement image_path column is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='sports-announcement-images' AND public=false
      AND file_size_limit=8388608
  ) THEN
    RAISE EXCEPTION 'private announcement image bucket is missing or misconfigured';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid='storage.objects'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'storage.objects RLS is not enabled';
  END IF;

  IF to_regprocedure('public.get_public_sports_announcements_v2(text)') IS NULL
     OR NOT has_function_privilege('anon','public.get_public_sports_announcements_v2(text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.get_public_sports_announcements_v2(text)','EXECUTE') THEN
    RAISE EXCEPTION 'public announcement image feed RPC or grants are missing';
  END IF;

  IF NOT has_column_privilege('authenticated','public.sports_public_announcements','image_path','UPDATE')
     OR has_column_privilege('anon','public.sports_public_announcements','image_path','SELECT') THEN
    RAISE EXCEPTION 'announcement image_path column grants are unsafe';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_public_announcements'
      AND policyname='sports_public_announcements_image_update' AND cmd='UPDATE'
  ) THEN
    RAISE EXCEPTION 'tenant-manager announcement image update policy is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_announcement_images_manager_select' AND cmd='SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_announcement_images_manager_insert' AND cmd='INSERT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_announcement_images_manager_update' AND cmd='UPDATE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_announcement_images_manager_delete' AND cmd='DELETE'
  ) THEN
    RAISE EXCEPTION 'announcement image tenant-manager storage policies are incomplete';
  END IF;
END;
$$;
