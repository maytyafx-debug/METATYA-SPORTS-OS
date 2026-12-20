-- Align direct honors-table reads and signed-image checks with active tenant publication.
BEGIN;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.id = p_honor_id
      AND t.status = 'active'
      AND h.is_public = true
      AND (h.recipient_display IS NULL OR h.consent_status = 'approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;

REVOKE ALL ON FUNCTION public.can_read_public_sports_honor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS sports_honors_public_select ON public.sports_honors;
CREATE POLICY sports_honors_public_select ON public.sports_honors
FOR SELECT TO anon, authenticated
USING (public.can_read_public_sports_honor(id));

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id = h.tenant_id
    WHERE h.image_path = p_path
      AND t.status = 'active'
      AND h.is_public = true
      AND (h.recipient_display IS NULL OR h.consent_status = 'approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  );
$$;

REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon, authenticated;

COMMIT;
