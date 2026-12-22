-- Private applicant-uploaded membership dues receipts.
-- Depends on 20261222170000_membership_payment_activation_gate.sql and the dues foundation.
-- Additive only; apply in an isolated test database first.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sports-member-dues-receipts',
  'sports-member-dues-receipts',
  false,
  10485760,
  ARRAY['application/pdf','image/jpeg','image/png','image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.sports_member_dues_invoices
  ADD COLUMN IF NOT EXISTS receipt_storage_path text,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_at timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS receipt_mime_type text,
  ADD COLUMN IF NOT EXISTS receipt_file_size bigint,
  ADD COLUMN IF NOT EXISTS receipt_original_file_name text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sports_member_dues_invoice_receipt_metadata_check'
      AND conrelid = 'public.sports_member_dues_invoices'::regclass
  ) THEN
    ALTER TABLE public.sports_member_dues_invoices
      ADD CONSTRAINT sports_member_dues_invoice_receipt_metadata_check
      CHECK (
        (
          receipt_storage_path IS NULL AND receipt_uploaded_at IS NULL
          AND receipt_uploaded_by IS NULL AND receipt_mime_type IS NULL
          AND receipt_file_size IS NULL AND receipt_original_file_name IS NULL
        )
        OR
        (
          receipt_storage_path IS NOT NULL AND receipt_uploaded_at IS NOT NULL
          AND receipt_uploaded_by IS NOT NULL
          AND receipt_mime_type IS NOT NULL
          AND receipt_mime_type IN ('application/pdf','image/jpeg','image/png','image/webp')
          AND receipt_file_size IS NOT NULL
          AND receipt_file_size BETWEEN 1 AND 10485760
          AND char_length(coalesce(receipt_original_file_name,'')) <= 200
          AND receipt_storage_path LIKE tenant_id::text || '/' || member_id::text || '/' || id::text || '/%'
        )
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS sports_member_dues_invoice_receipt_path_unique_idx
  ON public.sports_member_dues_invoices(receipt_storage_path)
  WHERE receipt_storage_path IS NOT NULL;

CREATE OR REPLACE FUNCTION public.submit_sports_member_dues_receipt(
  p_tenant_id uuid,
  p_invoice_id uuid,
  p_storage_path text,
  p_mime_type text,
  p_file_size bigint,
  p_original_file_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_invoice public.sports_member_dues_invoices%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_tenant_id IS NULL OR p_invoice_id IS NULL
     OR p_mime_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp')
     OR p_file_size NOT BETWEEN 1 AND 10485760
     OR p_original_file_name IS NULL
     OR char_length(p_original_file_name) > 200 THEN
    RAISE EXCEPTION 'invalid receipt metadata' USING ERRCODE = '22023';
  END IF;

  SELECT i.* INTO v_invoice
  FROM public.sports_member_dues_invoices i
  WHERE i.id = p_invoice_id AND i.tenant_id = p_tenant_id
    AND i.status = 'issued'
    AND i.receipt_storage_path IS NULL
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = i.tenant_id AND a.member_id = i.member_id
        AND a.user_id = auth.uid() AND tm.status = 'active' AND tm.role = 'member'
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice not found, not payable, already has a receipt, or access denied'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_storage_path !~ (
    '^' || p_tenant_id::text || '/' || v_invoice.member_id::text || '/'
    || p_invoice_id::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'
  ) THEN
    RAISE EXCEPTION 'receipt storage path is outside the invoice scope' USING ERRCODE = '22023';
  END IF;

  UPDATE public.sports_member_dues_invoices
  SET receipt_storage_path = p_storage_path,
      receipt_uploaded_at = now(),
      receipt_uploaded_by = auth.uid(),
      receipt_mime_type = p_mime_type,
      receipt_file_size = p_file_size,
      receipt_original_file_name = p_original_file_name,
      updated_at = now()
  WHERE id = p_invoice_id AND tenant_id = p_tenant_id;

  RETURN jsonb_build_object(
    'invoice_id', p_invoice_id,
    'receipt_uploaded_at', now(),
    'status', 'pending_manager_review'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_sports_member_dues_receipt(uuid,uuid,text,text,bigint,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_sports_member_dues_receipt(uuid,uuid,text,text,bigint,text)
  TO authenticated;

DROP POLICY IF EXISTS sports_member_dues_receipts_select ON storage.objects;
CREATE POLICY sports_member_dues_receipts_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'sports-member-dues-receipts'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[3] ~* '^[0-9a-f-]{36}$'
    AND (
      EXISTS (
        SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id = ((storage.foldername(name))[1])::uuid
          AND tm.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role IN ('owner','admin')
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_accounts a
        JOIN public.sports_tenant_memberships tm
          ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
        JOIN public.sports_member_dues_invoices i
          ON i.tenant_id = a.tenant_id AND i.member_id = a.member_id
        WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
          AND a.member_id = ((storage.foldername(name))[2])::uuid
          AND i.id = ((storage.foldername(name))[3])::uuid
          AND i.receipt_storage_path = objects.name
          AND a.user_id = (SELECT auth.uid())
          AND tm.status = 'active' AND tm.role = 'member'
      )
    )
  );

DROP POLICY IF EXISTS sports_member_dues_receipts_insert ON storage.objects;
CREATE POLICY sports_member_dues_receipts_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sports-member-dues-receipts'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[3] ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      JOIN public.sports_member_dues_invoices i
        ON i.tenant_id = a.tenant_id AND i.member_id = a.member_id
      WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
        AND a.member_id = ((storage.foldername(name))[2])::uuid
        AND i.id = ((storage.foldername(name))[3])::uuid
        AND i.status = 'issued' AND i.receipt_storage_path IS NULL
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

DROP POLICY IF EXISTS sports_member_dues_receipts_delete_orphan ON storage.objects;
CREATE POLICY sports_member_dues_receipts_delete_orphan
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'sports-member-dues-receipts'
    AND NOT EXISTS (
      SELECT 1 FROM public.sports_member_dues_invoices i
      WHERE i.receipt_storage_path = objects.name
    )
    AND EXISTS (
      SELECT 1 FROM public.sports_member_accounts a
      JOIN public.sports_tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.user_id = a.user_id
      WHERE a.tenant_id = ((storage.foldername(name))[1])::uuid
        AND a.member_id = ((storage.foldername(name))[2])::uuid
        AND a.user_id = (SELECT auth.uid())
        AND tm.status = 'active' AND tm.role = 'member'
    )
  );

COMMIT;
