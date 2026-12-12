-- Align announcement database access with the owner/admin API contract.
-- Draft creation remains column-scoped; publication is a checked SECURITY DEFINER RPC.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.sports_public_announcements'::regclass
      AND conname = 'sports_public_announcements_publication_state_check'
  ) THEN
    ALTER TABLE public.sports_public_announcements
      ADD CONSTRAINT sports_public_announcements_publication_state_check
      CHECK (is_public = (published_at IS NOT NULL)) NOT VALID;
  END IF;
END;
$$;

DROP POLICY IF EXISTS sports_public_announcements_manager_select
  ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_select
ON public.sports_public_announcements FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1
  FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND t.status = 'active'
    AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_public_announcements_manager_insert
  ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_insert
ON public.sports_public_announcements FOR INSERT TO authenticated
WITH CHECK (
  is_public = false
  AND published_at IS NULL
  AND published_by IS NULL
  AND created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_public_announcements.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
      AND m.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_public_announcements_manager_update
  ON public.sports_public_announcements;

REVOKE ALL ON public.sports_public_announcements
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_public_announcements TO authenticated;
GRANT INSERT (tenant_id, title, summary, body, category, starts_at, expires_at, created_by)
  ON public.sports_public_announcements TO authenticated;

CREATE OR REPLACE FUNCTION public.set_sports_announcement_publication(
  p_tenant_id uuid,
  p_announcement_id uuid,
  p_publish boolean
)
RETURNS TABLE (id uuid, is_public boolean, published_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_tenant_id IS NULL OR p_announcement_id IS NULL OR p_publish IS NULL THEN
    RAISE EXCEPTION 'publication request is incomplete' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.sports_tenants t
       WHERE t.id = p_tenant_id AND t.status = 'active'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.sports_tenant_memberships m
       WHERE m.tenant_id = p_tenant_id
         AND m.user_id = auth.uid()
         AND m.status = 'active'
         AND m.role IN ('owner','admin')
     ) THEN
    RAISE EXCEPTION 'announcement publication is not authorized'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.sports_public_announcements AS a
  SET is_public = p_publish,
      published_at = CASE WHEN p_publish THEN now() ELSE NULL END,
      published_by = CASE WHEN p_publish THEN auth.uid() ELSE NULL END,
      updated_at = now()
  WHERE a.id = p_announcement_id
    AND a.tenant_id = p_tenant_id
  RETURNING a.id, a.is_public, a.published_at;
END;
$$;
REVOKE ALL ON FUNCTION public.set_sports_announcement_publication(uuid,uuid,boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sports_announcement_publication(uuid,uuid,boolean)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.id, a.title, a.summary, a.category, a.starts_at, a.published_at
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.is_public = true
    AND a.published_at IS NOT NULL
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_announcements(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements(text)
  TO anon, authenticated;

COMMIT;
