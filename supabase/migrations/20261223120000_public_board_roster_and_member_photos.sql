BEGIN;

-- Public board roster is an explicit publication choice per appointment.
ALTER TABLE public.sports_board_membership_terms
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

GRANT UPDATE (is_public, updated_at)
  ON public.sports_board_membership_terms TO authenticated;

-- One canonical optional portrait per member; no duplicate board-person records.
ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS profile_photo_path text
  CHECK (
    profile_photo_path IS NULL OR profile_photo_path ~*
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}/[A-Za-z0-9-]+\.(jpg|jpeg|png|webp|avif)$'
  );

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS profile_photo_public_consent boolean NOT NULL DEFAULT false;

GRANT SELECT (profile_photo_path, profile_photo_public_consent) ON public.sports_members TO authenticated;
GRANT UPDATE (profile_photo_path, profile_photo_public_consent) ON public.sports_members TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-member-profiles', 'sports-member-profiles', false, 5242880,
  ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_member_profiles_manager_insert ON storage.objects;
CREATE POLICY sports_member_profiles_manager_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'sports-member-profiles'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_members sm
    WHERE sm.id = ((storage.foldername(name))[2])::uuid
      AND sm.tenant_id = ((storage.foldername(name))[1])::uuid
  )
);

DROP POLICY IF EXISTS sports_member_profiles_manager_update ON storage.objects;
CREATE POLICY sports_member_profiles_manager_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'sports-member-profiles'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  )
)
WITH CHECK (
  bucket_id = 'sports-member-profiles'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_member_profiles_manager_select ON storage.objects;
CREATE POLICY sports_member_profiles_manager_select
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'sports-member-profiles'
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  )
);

CREATE OR REPLACE FUNCTION public.can_read_public_sports_member_profile(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_members sm
    JOIN public.sports_board_membership_terms bt
      ON bt.member_id = sm.id AND bt.tenant_id = sm.tenant_id
    JOIN public.sports_tenants st ON st.id = sm.tenant_id
    WHERE sm.profile_photo_path = p_path
      AND sm.profile_photo_public_consent = true
      AND sm.status = 'active'
      AND bt.end_date IS NULL AND bt.is_public = true
      AND st.status = 'active'
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_member_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_member_profile(text) TO anon, authenticated;

DROP POLICY IF EXISTS sports_member_profiles_public_select ON storage.objects;
CREATE POLICY sports_member_profiles_public_select
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'sports-member-profiles'
  AND public.can_read_public_sports_member_profile(name)
);

CREATE OR REPLACE FUNCTION public.get_public_sports_board(p_tenant_slug text)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  position_title text,
  start_date date,
  profile_photo_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT sm.id, sm.full_name, bt.position_title_snapshot, bt.start_date,
         CASE WHEN sm.profile_photo_public_consent THEN sm.profile_photo_path ELSE NULL END
  FROM public.sports_board_membership_terms bt
  JOIN public.sports_members sm
    ON sm.id = bt.member_id AND sm.tenant_id = bt.tenant_id
  JOIN public.sports_tenants st ON st.id = bt.tenant_id
  WHERE st.slug = trim(coalesce(p_tenant_slug, ''))
    AND st.status = 'active'
    AND sm.status = 'active'
    AND bt.end_date IS NULL
    AND bt.is_public = true
  ORDER BY bt.start_date ASC, bt.position_title_snapshot ASC, sm.full_name ASC
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_board(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_board(text) TO anon, authenticated;

COMMIT;
