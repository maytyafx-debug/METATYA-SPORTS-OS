DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.sports_results', 'category_label', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'is_public', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_at', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_by', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'change_reason', 'INSERT') THEN
    RAISE EXCEPTION 'authenticated result creation is missing a required column privilege';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.sports_results', 'category_label', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_at', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_by', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated result editing/publication is missing a required column privilege';
  END IF;

  IF has_column_privilege('authenticated', 'public.sports_results', 'tenant_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'voided_at', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'voided_by', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'void_reason', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'status', 'INSERT') THEN
    RAISE EXCEPTION 'result write privileges exceed the intended least-privilege boundary';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results'
      AND column_name='category_label' AND data_type='text'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results'
      AND column_name='result_image_path' AND data_type='text'
  ) THEN
    RAISE EXCEPTION 'result form category/image columns are missing';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.sports_results', 'result_image_path', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'result_image_path', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'category_label', 'SELECT') THEN
    RAISE EXCEPTION 'result image/category column privileges are incomplete';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='sports-result-images' AND public=false
      AND file_size_limit=5242880
  ) THEN
    RAISE EXCEPTION 'private result image bucket is missing or misconfigured';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_result_images_manager_insert'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_result_images_manager_select'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_result_images_manager_update' AND cmd='UPDATE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='sports_result_images_manager_delete'
  ) THEN
    RAISE EXCEPTION 'tenant-scoped result image storage policies are incomplete';
  END IF;
END;
$$;
