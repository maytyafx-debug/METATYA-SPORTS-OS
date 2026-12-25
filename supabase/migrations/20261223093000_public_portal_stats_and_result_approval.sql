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
      WHERE d.tenant_id = t.id AND d.entry_type IN ('club', 'facility') AND d.is_public = true)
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


-- Keep the legacy feed-honors RPC aligned with the approved-publication
-- contract used by the canonical v2 Hall of Fame RPC.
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
         h.image_path,
         CASE WHEN h.subject_kind = 'team' THEN h.team_name ELSE h.recipient_display END
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id = h.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND h.is_public = true
    AND h.is_archived = false
    AND h.submission_status = 'approved'
    AND h.consent_status <> 'revoked'
    AND (h.subject_kind = 'team' OR
      ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status = 'approved'))
    AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ORDER BY h.achievement_year DESC, h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon, authenticated;

COMMIT;
