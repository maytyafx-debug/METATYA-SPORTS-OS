-- Private member identity documents and manager review workflow.
-- Additive migration: does not read, rewrite, or seed real member documents.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sports-member-identity-documents',
  'sports-member-identity-documents',
  false,
  10485760,
  ARRAY['application/pdf','image/jpeg','image/png','image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sports_member_identity_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  document_type text NOT NULL CHECK (document_type IN
    ('national_id','birth_certificate','guardian_consent','portrait','other')),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN
    ('application/pdf','image/jpeg','image/png','image/webp')),
  file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  original_file_name text CHECK (original_file_name IS NULL OR char_length(original_file_name) <= 200),
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN
    ('pending','approved','rejected','needs_reupload')),
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_member_identity_documents_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_identity_documents_path_scope_check
    CHECK (storage_path LIKE tenant_id::text || '/' || member_id::text || '/%'),
  CONSTRAINT sports_member_identity_documents_review_shape_check
    CHECK ((review_status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL)
      OR (review_status <> 'pending' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS sports_member_identity_documents_id_tenant_idx
  ON public.sports_member_identity_documents(id, tenant_id);
CREATE INDEX IF NOT EXISTS sports_member_identity_documents_member_idx
  ON public.sports_member_identity_documents(tenant_id, member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_member_identity_documents_review_idx
  ON public.sports_member_identity_documents(tenant_id, review_status, created_at DESC);

ALTER TABLE public.sports_member_identity_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_identity_documents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_identity_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_member_identity_documents TO authenticated;

CREATE POLICY sports_member_identity_documents_select_owner_or_manager
  ON public.sports_member_identity_documents FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_member_identity_documents.tenant_id
        AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = sports_member_identity_documents.tenant_id
        AND a.member_id = sports_member_identity_documents.member_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

CREATE POLICY sports_member_identity_documents_insert_owner_or_manager
  ON public.sports_member_identity_documents FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid()) AND (
      EXISTS (
        SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id = sports_member_identity_documents.tenant_id
          AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
          AND tm.role IN ('owner','admin')
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_accounts a
        JOIN public.sports_tenant_memberships tm
          ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
        WHERE a.tenant_id = sports_member_identity_documents.tenant_id
          AND a.member_id = sports_member_identity_documents.member_id
          AND a.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role = 'member'
      )
    )
  );

CREATE TABLE IF NOT EXISTS public.sports_member_identity_document_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL CHECK (from_status IN ('pending','approved','rejected','needs_reupload')),
  to_status text NOT NULL CHECK (to_status IN ('approved','rejected','needs_reupload')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (document_id, tenant_id)
    REFERENCES public.sports_member_identity_documents(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_identity_document_decisions_document_idx
  ON public.sports_member_identity_document_decisions(tenant_id, document_id, created_at DESC);
ALTER TABLE public.sports_member_identity_document_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_identity_document_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_identity_document_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_member_identity_document_decisions TO authenticated;
CREATE POLICY sports_member_identity_document_decisions_owner_or_manager_read
  ON public.sports_member_identity_document_decisions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_member_identity_document_decisions.tenant_id
        AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.sports_member_identity_documents d
      JOIN public.sports_member_accounts a
        ON a.tenant_id = d.tenant_id AND a.member_id = d.member_id
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE d.id = sports_member_identity_document_decisions.document_id
        AND d.tenant_id = sports_member_identity_document_decisions.tenant_id
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

-- Review decisions are append-only and manager-only; direct table UPDATE is never granted.
CREATE OR REPLACE FUNCTION public.review_sports_member_identity_document(
  p_document_id uuid,
  p_tenant_id uuid,
  p_review_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $identity_doc_review$
DECLARE
  v_document public.sports_member_identity_documents%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_review_status IS NULL
     OR p_review_status NOT IN ('approved','rejected','needs_reupload') THEN
    RAISE EXCEPTION 'invalid document review decision' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN
    RAISE EXCEPTION 'review note too long' USING ERRCODE='22023';
  END IF;

  SELECT d.* INTO v_document
  FROM public.sports_member_identity_documents d
  WHERE d.id = p_document_id AND d.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = d.tenant_id AND tm.user_id = auth.uid()
        AND tm.status = 'active' AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document not found or access denied' USING ERRCODE='P0002'; END IF;

  IF v_document.review_status = p_review_status AND v_document.review_note IS NOT DISTINCT FROM v_note THEN
    RETURN jsonb_build_object('document_id',p_document_id,'review_status',p_review_status,'idempotent',true);
  END IF;

  UPDATE public.sports_member_identity_documents
  SET review_status = p_review_status, review_note = v_note,
      reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
  WHERE id = p_document_id AND tenant_id = p_tenant_id;

  INSERT INTO public.sports_member_identity_document_decisions
    (tenant_id,document_id,member_id,actor_id,from_status,to_status,note)
  VALUES
    (p_tenant_id,p_document_id,v_document.member_id,auth.uid(),
     v_document.review_status,p_review_status,v_note);

  RETURN jsonb_build_object('document_id',p_document_id,'review_status',p_review_status,'idempotent',false);
END;
$identity_doc_review$;
REVOKE ALL ON FUNCTION public.review_sports_member_identity_document(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_identity_document(uuid,uuid,text,text) TO authenticated;

-- Private object access is limited to the linked athlete and active tenant managers.
DROP POLICY IF EXISTS sports_member_identity_documents_storage_select ON storage.objects;
CREATE POLICY sports_member_identity_documents_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'sports-member-identity-documents'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (
      EXISTS (
        SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
          AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
          AND tm.role IN ('owner','admin')
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_accounts a
        JOIN public.sports_tenant_memberships tm
          ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
        WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
          AND a.member_id = ((storage.foldername(name))[2])::uuid
          AND a.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role = 'member'
      )
    )
  );

DROP POLICY IF EXISTS sports_member_identity_documents_storage_insert ON storage.objects;
CREATE POLICY sports_member_identity_documents_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-member-identity-documents'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND (
      EXISTS (
        SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
          AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
          AND tm.role IN ('owner','admin')
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_accounts a
        JOIN public.sports_tenant_memberships tm
          ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
        WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
          AND a.member_id = ((storage.foldername(name))[2])::uuid
          AND a.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role = 'member'
      )
    )
  );

-- Permit rollback of an uploaded orphan only while no document row references it.
DROP POLICY IF EXISTS sports_member_identity_documents_storage_delete_orphan ON storage.objects;
CREATE POLICY sports_member_identity_documents_storage_delete_orphan
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'sports-member-identity-documents'
    AND NOT EXISTS (
      SELECT 1 FROM public.sports_member_identity_documents d
      WHERE d.storage_path = objects.name
    )
    AND (
      EXISTS (
        SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
          AND tm.user_id = (SELECT auth.uid()) AND tm.status = 'active'
          AND tm.role IN ('owner','admin')
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_accounts a
        JOIN public.sports_tenant_memberships tm
          ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
        WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
          AND a.member_id = ((storage.foldername(name))[2])::uuid
          AND a.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role = 'member'
      )
    )
  );

COMMIT;
