-- Unify the public Hall of Fame and honors gallery on sports_honors.
-- Preserve all legacy rows, IDs, private evidence paths, consent state, and approval history.
-- The legacy table remains intact for audit and rollback; this migration never deletes source rows/files.
BEGIN;

ALTER TABLE public.sports_honors
  ADD COLUMN IF NOT EXISTS subject_name text,
  ADD COLUMN IF NOT EXISTS achievement_date date,
  ADD COLUMN IF NOT EXISTS medal_type text,
  ADD COLUMN IF NOT EXISTS document_path text,
  ADD COLUMN IF NOT EXISTS legacy_hall_of_fame_id uuid;

ALTER TABLE public.sports_honors
  DROP CONSTRAINT IF EXISTS sports_honors_image_path_check,
  DROP CONSTRAINT IF EXISTS sports_honors_title_check,
  DROP CONSTRAINT IF EXISTS sports_honors_consent_status_check,
  DROP CONSTRAINT IF EXISTS sports_honors_recipient_display_check,
  DROP CONSTRAINT IF EXISTS sports_honors_achievement_year_check;

ALTER TABLE public.sports_honors
  ADD CONSTRAINT sports_honors_image_path_unified_check
    CHECK (
      image_path IS NULL OR image_path ~ (
        '^' || tenant_id::text || '/([A-Za-z0-9-]+\.(jpg|png|webp|avif)|hall-of-fame/[A-Za-z0-9-]+\.(jpg|png|webp|avif))$'
      )
    ),
  ADD CONSTRAINT sports_honors_title_unified_check
    CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  ADD CONSTRAINT sports_honors_consent_status_unified_check
    CHECK (consent_status IN ('pending','approved','not_required','revoked')),
  ADD CONSTRAINT sports_honors_recipient_display_unified_check
    CHECK (recipient_display IS NULL OR char_length(btrim(recipient_display)) BETWEEN 2 AND 160),
  ADD CONSTRAINT sports_honors_achievement_year_unified_check
    CHECK (achievement_year BETWEEN 1 AND 9999),
  ADD CONSTRAINT sports_honors_medal_type_check
    CHECK (medal_type IS NULL OR medal_type IN ('gold','silver','bronze')),
  ADD CONSTRAINT sports_honors_document_path_check
    CHECK (
      document_path IS NULL OR document_path ~ (
        '^' || tenant_id::text || '/([A-Za-z0-9-]+\.(pdf|jpg|png)|hall-of-fame/[A-Za-z0-9-]+\.(pdf|jpg|png))$'
      )
    );

CREATE UNIQUE INDEX IF NOT EXISTS sports_honors_legacy_hall_of_fame_uidx
  ON public.sports_honors(legacy_hall_of_fame_id)
  WHERE legacy_hall_of_fame_id IS NOT NULL;

-- Import every legacy champion into the canonical table.
-- A pending consent keeps the athlete name in the manager-only subject_name column.
INSERT INTO public.sports_honors (
  id, tenant_id, honor_type, title, sport_type, achievement_year, description,
  image_path, subject_name, recipient_display, consent_status, minor_subject,
  guardian_consent_confirmed, is_public, published_at, published_by, created_by,
  created_at, updated_at, achievement_date, medal_type, document_path,
  legacy_hall_of_fame_id
)
SELECT
  h.id,
  h.tenant_id,
  CASE WHEN h.medal_type IS NOT NULL THEN 'medal' ELSE 'achievement' END,
  btrim(h.display_title),
  h.discipline_name,
  EXTRACT(YEAR FROM h.achievement_date)::integer,
  h.biography,
  h.image_url,
  h.athlete_name,
  CASE WHEN h.consent_status = 'approved' THEN h.athlete_name ELSE NULL END,
  h.consent_status,
  h.minor_subject,
  h.guardian_consent_confirmed,
  (h.status = 'approved' AND h.consent_status = 'approved'
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)),
  CASE WHEN h.status = 'approved' THEN COALESCE(h.approved_at, h.created_at) ELSE NULL END,
  h.approved_by,
  h.created_by,
  h.created_at,
  h.updated_at,
  h.achievement_date,
  h.medal_type,
  h.document_url,
  h.id
FROM public.sports_hall_of_fame h
WHERE NOT EXISTS (
  SELECT 1 FROM public.sports_honors x
  WHERE x.legacy_hall_of_fame_id = h.id OR x.id = h.id
)
ON CONFLICT (id) DO NOTHING;

-- The public allowlist gains only the medal/date fields needed by the Hall of Fame.
-- Athlete identity pending consent and document paths remain manager-only.
GRANT SELECT (achievement_date, medal_type) ON public.sports_honors TO anon;
GRANT SELECT (subject_name, achievement_date, medal_type, document_path, legacy_hall_of_fame_id)
  ON public.sports_honors TO authenticated;

-- Public row access requires consent whenever an internal or public person identity is present.
CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.id = p_honor_id
      AND t.status = 'active'
      AND h.is_public = true
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor(uuid) TO anon, authenticated;

-- The public portal uses this SECURITY DEFINER RPC, so it must enforce the same consent
-- contract as table RLS and the standalone Hall of Fame endpoint.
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
    AND t.status = 'active'
    AND h.is_public = true
    AND h.consent_status <> 'revoked'
    AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved')
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

-- Public image signing is now resolved exclusively against canonical, approved honors rows.
CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_path = p_path
      AND t.status = 'active'
      AND h.is_public = true
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon, authenticated;

COMMIT;
