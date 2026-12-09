-- Controlled publication for public sports portal.
-- Application migration only; it is not applied to a live database.
BEGIN;

ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sports_events_public_tenant_date_idx
  ON public.sports_events(tenant_id, event_date) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS sports_results_public_tenant_created_idx
  ON public.sports_results(tenant_id, created_at DESC) WHERE is_public = true;

CREATE OR REPLACE FUNCTION public.get_public_sports_feed(p_tenant_slug text)
RETURNS TABLE (
  item_type text,
  item_id uuid,
  title text,
  sport_type text,
  event_date timestamptz,
  location text,
  score numeric,
  rank integer,
  published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT 'event'::text, e.id, e.title, e.sport_type, e.event_date,
         e.location, NULL::numeric, NULL::integer, e.published_at
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id = e.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND e.is_public = true
  UNION ALL
  SELECT 'result'::text, r.id, e.title, e.sport_type, e.event_date,
         e.location, r.score, r.rank, r.published_at
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
  JOIN public.sports_tenants t ON t.id = r.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND r.is_public = true AND e.is_public = true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_feed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed(text) TO anon, authenticated;

COMMIT;
