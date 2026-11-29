-- Read-only storage isolation assertions for disposable PostgreSQL/Supabase-compatible test DB.
-- Requires 20261125093159_sports_honors_storage.sql and
-- 20261125093205_sports_honors_active_tenant_publication.sql.
-- This test performs no DDL or data mutation.
\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_public boolean;
  v_limit bigint;
  v_manager_select text;
  v_manager_insert text;
  v_manager_delete text;
  v_public_select text;
  v_public_function text;
BEGIN
  SELECT public, file_size_limit
    INTO v_public, v_limit
  FROM storage.buckets
  WHERE id = 'sports-honors';

  IF NOT FOUND OR v_public IS DISTINCT FROM false OR v_limit <> 8388608 THEN
    RAISE EXCEPTION 'sports-honors bucket must exist, remain private, and enforce an 8 MiB limit';
  END IF;

  SELECT qual INTO v_manager_select
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'sports_honors_media_manager_select'
    AND cmd = 'SELECT';

  SELECT with_check INTO v_manager_insert
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'sports_honors_media_manager_insert'
    AND cmd = 'INSERT';

  SELECT qual INTO v_manager_delete
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'sports_honors_media_manager_delete'
    AND cmd = 'DELETE';

  IF v_manager_select IS NULL OR v_manager_insert IS NULL OR v_manager_delete IS NULL THEN
    RAISE EXCEPTION 'manager SELECT/INSERT/DELETE storage policies are incomplete';
  END IF;

  IF v_manager_select NOT LIKE '%sports_tenant_memberships%'
     OR v_manager_select NOT LIKE '%auth.uid%'
     OR v_manager_select NOT LIKE '%owner%'
     OR v_manager_select NOT LIKE '%admin%'
     OR v_manager_select NOT LIKE '%foldername%'
     OR v_manager_insert NOT LIKE '%sports_tenant_memberships%'
     OR v_manager_insert NOT LIKE '%auth.uid%'
     OR v_manager_insert NOT LIKE '%foldername%'
     OR v_manager_delete NOT LIKE '%sports_tenant_memberships%'
     OR v_manager_delete NOT LIKE '%auth.uid%'
     OR v_manager_delete NOT LIKE '%foldername%' THEN
    RAISE EXCEPTION 'manager storage policies do not bind file access to the path tenant and active manager membership';
  END IF;

  SELECT qual INTO v_public_select
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'sports_honors_media_public_select'
    AND cmd = 'SELECT';

  IF v_public_select IS NULL OR v_public_select NOT LIKE '%can_read_public_sports_honor_image%' THEN
    RAISE EXCEPTION 'public media policy must delegate to the guarded publication function';
  END IF;

  SELECT pg_get_functiondef('public.can_read_public_sports_honor_image(text)'::regprocedure)
    INTO v_public_function;

  IF v_public_function NOT LIKE '%sports_tenants%'
     OR v_public_function NOT LIKE '%status = ''active''%'
     OR v_public_function NOT LIKE '%is_public = true%'
     OR v_public_function NOT LIKE '%consent_status = ''approved''%'
     OR v_public_function NOT LIKE '%guardian_consent_confirmed%' THEN
    RAISE EXCEPTION 'public image function is missing active-tenant, publication, consent, or guardian checks';
  END IF;
END;
$assert$;
