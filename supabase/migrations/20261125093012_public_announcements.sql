BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_public_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 200),
  summary text NOT NULL CHECK (length(trim(summary)) BETWEEN 3 AND 500),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 3 AND 12000),
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('news','notice','general')),
  starts_at timestamptz,
  expires_at timestamptz,
  is_public boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR starts_at IS NULL OR expires_at > starts_at),
  UNIQUE(id, tenant_id)
);

CREATE INDEX IF NOT EXISTS sports_public_announcements_tenant_created_idx
  ON public.sports_public_announcements(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_public_announcements_public_idx
  ON public.sports_public_announcements(tenant_id, published_at DESC)
  WHERE is_public = true;

ALTER TABLE public.sports_public_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_public_announcements_manager_select ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_select
ON public.sports_public_announcements FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin','staff')
));

DROP POLICY IF EXISTS sports_public_announcements_manager_insert ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_insert
ON public.sports_public_announcements FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin','staff')
));

DROP POLICY IF EXISTS sports_public_announcements_manager_update ON public.sports_public_announcements;
CREATE POLICY sports_public_announcements_manager_update
ON public.sports_public_announcements FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin','staff')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_announcements.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner','admin','staff')
));

REVOKE ALL ON public.sports_public_announcements FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.sports_public_announcements TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_announcements(p_tenant_slug text)
RETURNS TABLE (
  id uuid, title text, summary text, category text,
  starts_at timestamptz, published_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.id, a.title, a.summary, a.category, a.starts_at, a.published_at
  FROM public.sports_public_announcements a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND a.is_public = true
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.expires_at IS NULL OR a.expires_at > now())
  ORDER BY a.published_at DESC NULLS LAST
  LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_announcements(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_announcements(text) TO anon, authenticated;

COMMIT;
