BEGIN;

ALTER TABLE public.sports_event_media
  ADD COLUMN IF NOT EXISTS gallery_section text NOT NULL DEFAULT 'competition';

ALTER TABLE public.sports_event_media
  DROP CONSTRAINT IF EXISTS sports_event_media_gallery_section_check,
  ADD CONSTRAINT sports_event_media_gallery_section_check
    CHECK (gallery_section IN ('important-event','competition','results'));

DROP FUNCTION IF EXISTS public.get_public_sports_event_gallery(text);

CREATE FUNCTION public.get_public_sports_event_gallery(p_tenant_slug text)
RETURNS TABLE (
  id uuid, event_id uuid, storage_path text, caption text, alt_text text,
  created_at timestamptz, event_title text, event_date timestamptz, event_location text,
  event_description text, caption_position text, gallery_section text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT media.id, media.event_id, media.storage_path, media.caption,
         media.alt_text, media.created_at, e.title, e.event_date, e.location,
         media.event_description, media.caption_position, media.gallery_section
  FROM public.sports_event_media media
  JOIN public.sports_events e
    ON e.id = media.event_id AND e.tenant_id = media.tenant_id
  JOIN public.sports_tenants t ON t.id = media.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND media.is_public = true
    AND e.is_public = true
    AND e.status <> 'cancelled'
  ORDER BY media.created_at DESC
  LIMIT 120;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_event_gallery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_event_gallery(text) TO anon, authenticated;

COMMIT;
