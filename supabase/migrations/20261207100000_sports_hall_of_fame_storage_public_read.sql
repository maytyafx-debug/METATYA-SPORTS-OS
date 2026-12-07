-- Align private-bucket public image authorization with the current Hall of Fame table.
-- Evidence documents remain private; only approved, consent-cleared champion images may be signed.
BEGIN;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_hall_of_fame h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_url = p_path
      AND t.status = 'active'
      AND h.status = 'approved'
      AND h.consent_status = 'approved'
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;

REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon, authenticated;

COMMIT;
