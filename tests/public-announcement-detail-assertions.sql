\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF NOT has_function_privilege('anon','public.get_public_sports_announcement_detail(text,uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.get_public_sports_announcement_detail(text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'public announcement detail RPC execution grants are missing';
  END IF;
  IF has_table_privilege('anon','public.sports_public_announcements','SELECT') THEN
    RAISE EXCEPTION 'anonymous users can directly read announcement records';
  END IF;
  IF NOT has_column_privilege('authenticated','public.sports_public_announcements','title','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_public_announcements','body','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_public_announcements','updated_at','UPDATE')
     OR has_column_privilege('authenticated','public.sports_public_announcements','is_public','UPDATE')
     OR has_column_privilege('authenticated','public.sports_public_announcements','tenant_id','UPDATE')
     OR NOT has_table_privilege('authenticated','public.sports_public_announcements','DELETE') THEN
    RAISE EXCEPTION 'announcement manager edit/delete column privileges are missing or over-broad';
  END IF;
  IF NOT has_column_privilege('authenticated','public.sports_public_announcements','image_path','UPDATE')
     OR NOT has_function_privilege('anon','public.get_public_sports_announcement_detail_v2(text,uuid)','EXECUTE')
     OR NOT has_function_privilege('anon','public.get_public_sports_announcements_full(text)','EXECUTE') THEN
    RAISE EXCEPTION 'announcement image column or public image metadata RPC grants are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'sports-announcement-images'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','image/avif']
  ) THEN
    RAISE EXCEPTION 'private announcement image bucket or upload limits are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_announcement_images_manager_insert'
      AND cmd = 'INSERT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sports_announcement_images_public_select'
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'tenant-scoped announcement image storage policies are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sports_public_announcements'
      AND policyname = 'sports_public_announcements_manager_update'
      AND cmd = 'UPDATE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sports_public_announcements'
      AND policyname = 'sports_public_announcements_manager_delete'
      AND cmd = 'DELETE'
  ) THEN
    RAISE EXCEPTION 'tenant-scoped announcement manager policies are missing';
  END IF;
END;
$$;

INSERT INTO public.sports_public_announcements(
  id,tenant_id,title,summary,body,category,is_public,published_at,starts_at,expires_at
) VALUES
(
  '50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic public article','Public summary','Full public article body','news',
  true,now(),now()-interval '1 day',now()+interval '1 day'
),
(
  '50000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic private draft','Private summary','Private draft body','notice',
  false,NULL,NULL,NULL
),
(
  '50000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic expired article','Expired summary','Expired body','news',
  true,now()-interval '2 days',now()-interval '3 days',now()-interval '1 day'
),
(
  '50000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic manager editable draft','Editable summary','Editable draft body','notice',
  false,NULL,NULL,NULL
),
(
  '50000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic manager deletable draft','Delete summary','Delete draft body','general',
  false,NULL,NULL,NULL
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
UPDATE public.sports_public_announcements
SET title='Synthetic manager edited draft', updated_at=now()
WHERE id='50000000-0000-4000-8000-000000000004'
  AND tenant_id='10000000-0000-4000-8000-000000000001';
DELETE FROM public.sports_public_announcements
WHERE id='50000000-0000-4000-8000-000000000005'
  AND tenant_id='10000000-0000-4000-8000-000000000001'
  AND is_public=false;
DO $assert$
BEGIN
  BEGIN
    UPDATE public.sports_public_announcements SET is_public=true
    WHERE id='50000000-0000-4000-8000-000000000004';
    RAISE EXCEPTION 'manager could bypass publication RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.sports_public_announcements
    SET tenant_id='10000000-0000-4000-8000-000000000002'
    WHERE id='50000000-0000-4000-8000-000000000004';
    RAISE EXCEPTION 'manager could reassign announcement tenant';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM public.sports_public_announcements
  WHERE id='50000000-0000-4000-8000-000000000001';
  IF FOUND THEN RAISE EXCEPTION 'manager deleted a published announcement'; END IF;
END;
$assert$;
RESET ROLE;

DO $assert$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_public_announcements
    WHERE id='50000000-0000-4000-8000-000000000004'
      AND title='Synthetic manager edited draft'
  ) THEN RAISE EXCEPTION 'authorized manager edit did not persist'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.sports_public_announcements
    WHERE id='50000000-0000-4000-8000-000000000005'
  ) THEN RAISE EXCEPTION 'authorized manager draft deletion did not persist'; END IF;
END;
$assert$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
UPDATE public.sports_public_announcements
SET title='Unauthorized member edit'
WHERE id='50000000-0000-4000-8000-000000000004';
DELETE FROM public.sports_public_announcements
WHERE id='50000000-0000-4000-8000-000000000004';
RESET ROLE;
DO $assert$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_public_announcements
    WHERE id='50000000-0000-4000-8000-000000000004'
      AND title='Synthetic manager edited draft'
  ) THEN RAISE EXCEPTION 'non-manager changed or deleted an announcement'; END IF;
END;
$assert$;

SET ROLE anon;
DO $$
DECLARE v_body text; v_count integer;
BEGIN
  SELECT body INTO v_body
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000001'
  );
  IF v_body IS DISTINCT FROM 'Full public article body' THEN
    RAISE EXCEPTION 'published article detail was not returned';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000002'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'private draft leaked through public detail RPC'; END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'expired article leaked through public detail RPC'; END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-two','50000000-0000-4000-8000-000000000001'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'article leaked across tenant boundary'; END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
\echo 'Public announcement article detail visibility and tenant isolation assertions passed.'
