BEGIN;

ALTER TABLE public.sports_event_media
  ADD COLUMN IF NOT EXISTS event_description text,
  ADD COLUMN IF NOT EXISTS caption_position text NOT NULL DEFAULT 'below';

ALTER TABLE public.sports_event_media
  DROP CONSTRAINT IF EXISTS sports_event_media_event_description_check,
  ADD CONSTRAINT sports_event_media_event_description_check
    CHECK (event_description IS NULL OR length(event_description) <= 1200),
  DROP CONSTRAINT IF EXISTS sports_event_media_caption_position_check,
  ADD CONSTRAINT sports_event_media_caption_position_check
    CHECK (caption_position IN ('below','overlay-top','overlay-center','overlay-bottom'));

DROP FUNCTION IF EXISTS public.get_public_sports_event_gallery(text);

CREATE FUNCTION public.get_public_sports_event_gallery(p_tenant_slug text)
RETURNS TABLE (
  id uuid, event_id uuid, storage_path text, caption text, alt_text text,
  created_at timestamptz, event_title text, event_date timestamptz, event_location text,
  event_description text, caption_position text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT media.id, media.event_id, media.storage_path, media.caption,
         media.alt_text, media.created_at, e.title, e.event_date, e.location,
         media.event_description, media.caption_position
  FROM public.sports_event_media media
  JOIN public.sports_events e
    ON e.id = media.event_id AND e.tenant_id = media.tenant_id
  JOIN public.sports_tenants t ON t.id = media.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND media.is_public = true
    AND e.is_public = true
    AND e.status = 'completed'
  ORDER BY media.created_at DESC
  LIMIT 60;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_event_gallery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_event_gallery(text) TO anon, authenticated;

COMMIT;
