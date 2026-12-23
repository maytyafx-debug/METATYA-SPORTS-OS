BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_event_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  event_id uuid NOT NULL,
  storage_path text NOT NULL UNIQUE,
  caption text,
  alt_text text NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT sports_event_media_event_tenant_fkey
    FOREIGN KEY (event_id, tenant_id)
    REFERENCES public.sports_events(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_event_media_alt_text_check
    CHECK (length(trim(alt_text)) BETWEEN 3 AND 240),
  CONSTRAINT sports_event_media_caption_check
    CHECK (caption IS NULL OR length(caption) <= 500),
  CONSTRAINT sports_event_media_storage_path_check
    CHECK (storage_path LIKE tenant_id::text || '/' || event_id::text || '/%')
);

CREATE INDEX IF NOT EXISTS sports_event_media_public_idx
  ON public.sports_event_media (tenant_id, event_id, created_at DESC)
  WHERE is_public = true;

ALTER TABLE public.sports_event_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_event_media_manager_select ON public.sports_event_media;
CREATE POLICY sports_event_media_manager_select ON public.sports_event_media
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_media.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));

DROP POLICY IF EXISTS sports_event_media_manager_insert ON public.sports_event_media;
CREATE POLICY sports_event_media_manager_insert ON public.sports_event_media
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = sports_event_media.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    AND EXISTS (
      SELECT 1 FROM public.sports_events e
      WHERE e.id = sports_event_media.event_id
        AND e.tenant_id = sports_event_media.tenant_id
    )
  );

DROP POLICY IF EXISTS sports_event_media_manager_update ON public.sports_event_media;
CREATE POLICY sports_event_media_manager_update ON public.sports_event_media
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_media.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_media.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));

DROP POLICY IF EXISTS sports_event_media_manager_delete ON public.sports_event_media;
CREATE POLICY sports_event_media_manager_delete ON public.sports_event_media
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_media.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));


DROP POLICY IF EXISTS sports_event_media_public_select ON public.sports_event_media;
CREATE POLICY sports_event_media_public_select ON public.sports_event_media
  FOR SELECT TO anon, authenticated
  USING (
    is_public = true
    AND EXISTS (
      SELECT 1 FROM public.sports_events e
      JOIN public.sports_tenants t ON t.id = e.tenant_id
      WHERE e.id = sports_event_media.event_id
        AND e.tenant_id = sports_event_media.tenant_id
        AND e.is_public = true AND e.status = 'completed'
        AND t.status = 'active'
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sports_event_media TO authenticated;
GRANT SELECT ON public.sports_event_media TO anon;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-event-gallery', 'sports-event-gallery', false, 8388608,
        ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS sports_event_gallery_manager_select ON storage.objects;
CREATE POLICY sports_event_gallery_manager_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_insert ON storage.objects;
CREATE POLICY sports_event_gallery_manager_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-event-gallery'
    AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
    AND split_part(name, '/', 2) ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    AND EXISTS (
      SELECT 1 FROM public.sports_events e
      WHERE e.id = split_part(name, '/', 2)::uuid
        AND e.tenant_id = split_part(name, '/', 1)::uuid
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_delete ON storage.objects;
CREATE POLICY sports_event_gallery_manager_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_public_select ON storage.objects;
CREATE POLICY sports_event_gallery_public_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_event_media media
      JOIN public.sports_events e
        ON e.id = media.event_id AND e.tenant_id = media.tenant_id
      JOIN public.sports_tenants t ON t.id = media.tenant_id
      WHERE media.storage_path = name
        AND media.is_public = true
        AND e.is_public = true
        AND e.status = 'completed'
        AND t.status = 'active'
    )
  );

COMMIT;

    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_insert ON storage.objects;
CREATE POLICY sports_event_gallery_manager_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-event-gallery'
    AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
    AND split_part(name, '/', 2) ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    AND EXISTS (
      SELECT 1 FROM public.sports_events e
      WHERE e.id = split_part(name, '/', 2)::uuid
        AND e.tenant_id = split_part(name, '/', 1)::uuid
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_delete ON storage.objects;
CREATE POLICY sports_event_gallery_manager_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_public_select ON storage.objects;
CREATE POLICY sports_event_gallery_public_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_event_media media
      JOIN public.sports_events e
        ON e.id = media.event_id AND e.tenant_id = media.tenant_id
      JOIN public.sports_tenants t ON t.id = media.tenant_id
      WHERE media.storage_path = name
        AND media.is_public = true
        AND e.is_public = true
        AND e.status = 'completed'
        AND t.status = 'active'
    )
  );

COMMIT;

    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_public_select ON storage.objects;
CREATE POLICY sports_event_gallery_public_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_event_media media
      JOIN public.sports_events e
        ON e.id = media.event_id AND e.tenant_id = media.tenant_id
      JOIN public.sports_tenants t ON t.id = media.tenant_id
      WHERE media.storage_path = name
        AND media.is_public = true
        AND e.is_public = true
        AND e.status = 'completed'
        AND t.status = 'active'
    )
  );

COMMIT;

    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_insert ON storage.objects;
CREATE POLICY sports_event_gallery_manager_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-event-gallery'
    AND split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
    AND split_part(name, '/', 2) ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
    AND EXISTS (
      SELECT 1 FROM public.sports_events e
      WHERE e.id = split_part(name, '/', 2)::uuid
        AND e.tenant_id = split_part(name, '/', 1)::uuid
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_manager_delete ON storage.objects;
CREATE POLICY sports_event_gallery_manager_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships m
      WHERE m.tenant_id = split_part(name, '/', 1)::uuid
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active' AND m.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_event_gallery_public_select ON storage.objects;
CREATE POLICY sports_event_gallery_public_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'sports-event-gallery'
    AND EXISTS (
      SELECT 1 FROM public.sports_event_media media
      JOIN public.sports_events e
        ON e.id = media.event_id AND e.tenant_id = media.tenant_id
      JOIN public.sports_tenants t ON t.id = media.tenant_id
      WHERE media.storage_path = name
        AND media.is_public = true
        AND e.is_public = true
        AND e.status = 'completed'
        AND t.status = 'active'
    )
  );

COMMIT;
