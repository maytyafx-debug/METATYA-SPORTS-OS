BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_honors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  honor_type text NOT NULL CHECK (honor_type IN ('championship','cup','medal','title','achievement')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 200),
  competition_name text,
  sport_type text,
  achievement_year integer NOT NULL CHECK (achievement_year BETWEEN 1900 AND 2200),
  achievement_level text CHECK (achievement_level IS NULL OR achievement_level IN ('local','provincial','national','international')),
  description text CHECK (description IS NULL OR length(description) <= 3000),
  image_path text CHECK (image_path IS NULL OR image_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[A-Za-z0-9-]+\.(jpg|png|webp|avif)$'),
  recipient_display text CHECK (recipient_display IS NULL OR length(trim(recipient_display)) BETWEEN 2 AND 120),
  consent_status text NOT NULL DEFAULT 'pending' CHECK (consent_status IN ('pending','approved','not_required')),
  minor_subject boolean NOT NULL DEFAULT false,
  guardian_consent_confirmed boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id, tenant_id),
  CHECK (recipient_display IS NULL OR consent_status = 'approved'),
  CHECK (NOT minor_subject OR guardian_consent_confirmed)
);

CREATE INDEX IF NOT EXISTS sports_honors_tenant_year_idx
  ON public.sports_honors(tenant_id, achievement_year DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_honors_public_idx
  ON public.sports_honors(tenant_id, achievement_year DESC)
  WHERE is_public = true;

ALTER TABLE public.sports_honors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_honors_manager_select ON public.sports_honors;
CREATE POLICY sports_honors_manager_select ON public.sports_honors
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_honors.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_honors_public_select ON public.sports_honors;
CREATE POLICY sports_honors_public_select ON public.sports_honors
FOR SELECT TO anon USING (
  is_public = true
  AND (recipient_display IS NULL OR consent_status = 'approved')
  AND (NOT minor_subject OR guardian_consent_confirmed)
);
GRANT SELECT (id, tenant_id, honor_type, title, competition_name, sport_type, achievement_year,
  achievement_level, description, image_path, recipient_display)
ON public.sports_honors TO anon;
DROP POLICY IF EXISTS sports_honors_manager_insert ON public.sports_honors;
CREATE POLICY sports_honors_manager_insert ON public.sports_honors
FOR INSERT TO authenticated WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_honors.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));
DROP POLICY IF EXISTS sports_honors_manager_update ON public.sports_honors;
CREATE POLICY sports_honors_manager_update ON public.sports_honors
FOR UPDATE TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_honors.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
)) WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_honors.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));
GRANT SELECT (id, tenant_id, honor_type, title, competition_name, sport_type, achievement_year,
  achievement_level, description, image_path, recipient_display, consent_status, minor_subject,
  guardian_consent_confirmed, is_public, published_at, created_at)
ON public.sports_honors TO authenticated;
REVOKE ALL ON public.sports_honors FROM anon, PUBLIC;
GRANT INSERT, UPDATE ON public.sports_honors TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_honors(p_tenant_slug text)
RETURNS TABLE (
  id uuid, honor_type text, title text, competition_name text, sport_type text,
  achievement_year integer, achievement_level text, description text,
  image_path text, recipient_display text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT h.id, h.honor_type, h.title, h.competition_name, h.sport_type,
         h.achievement_year, h.achievement_level, h.description,
         h.image_path, h.recipient_display
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id = h.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND h.is_public = true
    AND (h.recipient_display IS NULL OR h.consent_status = 'approved')
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

COMMIT;
