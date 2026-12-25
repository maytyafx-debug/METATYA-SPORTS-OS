BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_tenant_public_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  president_phone text,
  secretary_phone text,
  telegram_url text,
  instagram_url text,
  bale_url text,
  is_public boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_tenant_public_contacts_phone_check CHECK (
    (president_phone IS NULL OR length(trim(president_phone)) BETWEEN 5 AND 32)
    AND (secretary_phone IS NULL OR length(trim(secretary_phone)) BETWEEN 5 AND 32)
  ),
  CONSTRAINT sports_tenant_public_contacts_url_check CHECK (
    (telegram_url IS NULL OR telegram_url ~* '^https://')
    AND (instagram_url IS NULL OR instagram_url ~* '^https://')
    AND (bale_url IS NULL OR bale_url ~* '^https://')
  )
);

ALTER TABLE public.sports_tenant_public_contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY sports_tenant_public_contacts_manager_select
  ON public.sports_tenant_public_contacts FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_tenant_public_contacts.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));

CREATE POLICY sports_tenant_public_contacts_manager_insert
  ON public.sports_tenant_public_contacts FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = sports_tenant_public_contacts.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

CREATE POLICY sports_tenant_public_contacts_manager_update
  ON public.sports_tenant_public_contacts FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_tenant_public_contacts.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ))
  WITH CHECK (
    updated_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = sports_tenant_public_contacts.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

GRANT SELECT, INSERT, UPDATE ON public.sports_tenant_public_contacts TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_tenant_contacts(p_tenant_slug text)
RETURNS TABLE (
  president_phone text,
  secretary_phone text,
  telegram_url text,
  instagram_url text,
  bale_url text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.president_phone, c.secretary_phone,
         c.telegram_url, c.instagram_url, c.bale_url
  FROM public.sports_tenant_public_contacts c
  JOIN public.sports_tenants t ON t.id = c.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND c.is_public = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_tenant_contacts(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_tenant_contacts(text) TO anon, authenticated;

COMMIT;
