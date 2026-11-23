BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_public_directory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('club','facility')),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 180),
  sport_type text,
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 2 AND 100),
  public_address text,
  public_phone text,
  website_url text,
  description text CHECK (description IS NULL OR length(description) <= 3000),
  is_public boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id, tenant_id),
  CHECK (public_phone IS NULL OR length(public_phone) <= 30),
  CHECK (website_url IS NULL OR website_url ~ '^https?://')
);

CREATE INDEX IF NOT EXISTS sports_public_directory_tenant_type_idx
  ON public.sports_public_directory(tenant_id, entry_type, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_public_directory_public_idx
  ON public.sports_public_directory(tenant_id, entry_type, name)
  WHERE is_public = true;

ALTER TABLE public.sports_public_directory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_public_directory_manager_select ON public.sports_public_directory;
CREATE POLICY sports_public_directory_manager_select
ON public.sports_public_directory FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_directory.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));
DROP POLICY IF EXISTS sports_public_directory_manager_insert ON public.sports_public_directory;
CREATE POLICY sports_public_directory_manager_insert
ON public.sports_public_directory FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_directory.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));
DROP POLICY IF EXISTS sports_public_directory_manager_update ON public.sports_public_directory;
CREATE POLICY sports_public_directory_manager_update
ON public.sports_public_directory FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_directory.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_directory.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin')
));
REVOKE ALL ON public.sports_public_directory FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.sports_public_directory TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_directory(p_tenant_slug text)
RETURNS TABLE (
  id uuid, entry_type text, name text, sport_type text, city text,
  public_address text, public_phone text, website_url text, description text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT d.id, d.entry_type, d.name, d.sport_type, d.city,
         d.public_address, d.public_phone, d.website_url, d.description
  FROM public.sports_public_directory d
  JOIN public.sports_tenants t ON t.id = d.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND d.is_public = true
  ORDER BY d.entry_type, d.name
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_directory(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_directory(text) TO anon, authenticated;

COMMIT;
