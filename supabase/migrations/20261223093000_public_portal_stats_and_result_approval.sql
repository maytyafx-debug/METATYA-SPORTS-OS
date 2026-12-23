BEGIN;

-- Public portal statistics are aggregate-only and scoped to one active tenant.
CREATE OR REPLACE FUNCTION public.get_public_sports_portal_stats(p_tenant_slug text)
RETURNS TABLE(active_members bigint, completed_events bigint, active_clubs bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    (SELECT count(*) FROM public.sports_members m
      WHERE m.tenant_id = t.id AND m.status = 'active'),
    (SELECT count(*) FROM public.sports_events e
      WHERE e.tenant_id = t.id AND e.status = 'completed' AND e.is_public = true),
    (SELECT count(*) FROM public.sports_public_directory d
      WHERE d.tenant_id = t.id AND d.entry_type = 'club' AND d.is_public = true)
  FROM public.sports_tenants t
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_portal_stats(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_portal_stats(text) TO anon;

-- Keep the public feed's result gate explicit, even though the table constraint
-- also prevents publishing a result before approval.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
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
    AND t.status = 'active'
    AND e.status <> 'cancelled'
    AND e.is_public = true
  UNION ALL
  SELECT 'result'::text, r.id, e.title, e.sport_type, e.event_date,
         e.location, r.score, r.rank, r.published_at
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
  JOIN public.sports_tenants t ON t.id = r.tenant_id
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
REVOKE ALL ON FUNCTION public.get_public_sports_feed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed(text) TO anon, authenticated;

COMMIT;
