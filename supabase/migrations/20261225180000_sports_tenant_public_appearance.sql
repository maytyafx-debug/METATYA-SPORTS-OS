BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_tenant_public_appearance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  background_color text NOT NULL DEFAULT '#0B1730',
  background_image_path text,
  background_overlay integer NOT NULL DEFAULT 42,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_tenant_public_appearance_color_check CHECK (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT sports_tenant_public_appearance_overlay_check CHECK (background_overlay BETWEEN 0 AND 90),
  CONSTRAINT sports_tenant_public_appearance_image_path_check CHECK (
    background_image_path IS NULL OR
    background_image_path ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'
  )
);

ALTER TABLE public.sports_tenant_public_appearance ENABLE ROW LEVEL SECURITY;

CREATE POLICY sports_tenant_public_appearance_manager_select
  ON public.sports_tenant_public_appearance FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_tenant_public_appearance.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));

CREATE POLICY sports_tenant_public_appearance_manager_insert
  ON public.sports_tenant_public_appearance FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND updated_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = sports_tenant_public_appearance.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

CREATE POLICY sports_tenant_public_appearance_manager_update
  ON public.sports_tenant_public_appearance FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_tenant_public_appearance.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ))
  WITH CHECK (
    updated_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = sports_tenant_public_appearance.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

GRANT SELECT, INSERT, UPDATE ON public.sports_tenant_public_appearance TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-public-appearance', 'sports-public-appearance', true, 4194304, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 4194304,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp'];

CREATE POLICY sports_public_appearance_image_manager_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-public-appearance'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id::text = (storage.foldername(name))[1]
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

CREATE POLICY sports_public_appearance_image_manager_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'sports-public-appearance'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id::text = (storage.foldername(name))[1]
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  )
  WITH CHECK (
    bucket_id = 'sports-public-appearance'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id::text = (storage.foldername(name))[1]
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

CREATE OR REPLACE FUNCTION public.get_public_sports_tenant_appearance(p_tenant_slug text)
RETURNS TABLE (
  background_color text,
  background_image_path text,
  background_overlay integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.background_color, a.background_image_path, a.background_overlay
  FROM public.sports_tenant_public_appearance a
  JOIN public.sports_tenants t ON t.id = a.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_tenant_appearance(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_tenant_appearance(text) TO anon, authenticated;

COMMIT;
