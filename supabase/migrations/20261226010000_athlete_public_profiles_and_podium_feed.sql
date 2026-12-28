-- Consent-gated athlete portraits and category-aware public podium results.
-- Additive only: preserves existing members, results, media and the legacy public feed RPC.
BEGIN;

ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS category_label text
    CHECK (category_label IS NULL OR char_length(category_label) <= 120);

CREATE TABLE IF NOT EXISTS public.sports_member_public_profiles (
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  photo_path text,
  consent_status text NOT NULL DEFAULT 'pending'
    CHECK (consent_status IN ('pending','approved','revoked')),
  is_public boolean NOT NULL DEFAULT false,
  guardian_consent_required boolean NOT NULL DEFAULT false,
  guardian_consent_confirmed boolean NOT NULL DEFAULT false,
  consent_confirmed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (tenant_id, member_id),
  FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_public_profiles_public_consent_check
    CHECK (NOT is_public OR (consent_status = 'approved'
      AND (NOT guardian_consent_required OR guardian_consent_confirmed)))
);

ALTER TABLE public.sports_member_public_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_public_profiles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_member_public_profiles TO authenticated;

DROP POLICY IF EXISTS sports_member_public_profiles_manager_only
  ON public.sports_member_public_profiles;
CREATE POLICY sports_member_public_profiles_manager_only
  ON public.sports_member_public_profiles FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_public_profiles.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_public_profiles.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-athlete-profiles', 'sports-athlete-profiles', false, 5242880,
        ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_athlete_profiles_manager_read ON storage.objects;
CREATE POLICY sports_athlete_profiles_manager_read ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'sports-athlete-profiles'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_athlete_profiles_manager_insert ON storage.objects;
CREATE POLICY sports_athlete_profiles_manager_insert ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'sports-athlete-profiles'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_athlete_profiles_manager_update ON storage.objects;
CREATE POLICY sports_athlete_profiles_manager_update ON storage.objects
  FOR UPDATE TO authenticated USING (
    bucket_id = 'sports-athlete-profiles'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  ) WITH CHECK (
    bucket_id = 'sports-athlete-profiles'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );

-- Independent private media for each result (not an athlete identity portrait).
ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS result_image_path text;

-- The results table uses column-level grants; explicitly expose only the new result fields.
GRANT SELECT (category_label, result_image_path),
      INSERT (category_label, result_image_path),
      UPDATE (category_label, result_image_path)
  ON public.sports_results TO authenticated, service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-result-images', 'sports-result-images', false, 5242880,
        ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS sports_result_images_manager_read ON storage.objects;
CREATE POLICY sports_result_images_manager_read ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'sports-result-images'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_result_images_manager_insert ON storage.objects;
CREATE POLICY sports_result_images_manager_insert ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'sports-result-images'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_result_images_manager_update ON storage.objects;
CREATE POLICY sports_result_images_manager_update ON storage.objects
  FOR UPDATE TO authenticated USING (
    bucket_id = 'sports-result-images'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  ) WITH CHECK (
    bucket_id = 'sports-result-images'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_result_images_manager_delete ON storage.objects;
CREATE POLICY sports_result_images_manager_delete ON storage.objects
  FOR DELETE TO authenticated USING (
    bucket_id = 'sports-result-images'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text = split_part(name, '/', 1)
        AND tm.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  );

CREATE OR REPLACE FUNCTION public.get_public_sports_feed_v2(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, event_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz, member_name text, photo_path text,
  medal_type text, category_label text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT 'event'::text, e.id, e.id, e.title, e.sport_type, e.event_date,
         e.location, NULL::numeric, NULL::integer, e.published_at,
         NULL::text, NULL::text, NULL::text, NULL::text
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id = e.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND e.status <> 'cancelled'
    AND e.is_public = true
  UNION ALL
  SELECT 'result'::text, r.id, e.id, e.title, e.sport_type, e.event_date,
         e.location, r.score, r.rank, r.published_at,
         CASE WHEN mp.consent_status = 'approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           THEN sm.full_name ELSE NULL END,
         CASE WHEN mp.consent_status = 'approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           THEN mp.photo_path ELSE NULL END,
         CASE r.rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver'
           WHEN 3 THEN 'bronze' ELSE NULL END,
         r.category_label
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
  JOIN public.sports_tenants t ON t.id = r.tenant_id
  LEFT JOIN public.sports_members sm
    ON sm.id = r.member_id AND sm.tenant_id = r.tenant_id
  LEFT JOIN public.sports_member_public_profiles mp
    ON mp.member_id = r.member_id AND mp.tenant_id = r.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND r.status = 'active'
    AND r.approval_status = 'approved'
    AND r.is_public = true
    AND e.status = 'completed'
    AND e.is_public = true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed_v2(text) TO anon, authenticated;

COMMIT;
