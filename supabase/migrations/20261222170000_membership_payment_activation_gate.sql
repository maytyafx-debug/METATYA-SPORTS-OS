-- Membership activation requires verified identity documents and a paid dues invoice.
-- Inactive, identity-verified members may receive an invoice so payment can precede activation.
-- Source migration only: do not apply to the primary database without separate approval.
BEGIN;

CREATE OR REPLACE FUNCTION public.create_sports_member_dues_invoice(
  p_tenant_id uuid,
  p_member_id uuid,
  p_tariff_id uuid,
  p_period_label text,
  p_due_date date DEFAULT NULL
)
RETURNS TABLE (
  invoice_id uuid,
  member_id uuid,
  tariff_id uuid,
  period_label text,
  amount numeric,
  currency text,
  due_date date,
  status text,
  issued_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_amount numeric(20,4);
  v_currency text;
  v_invoice_id uuid;
  v_member public.sports_members%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_tenant_id IS NULL OR p_member_id IS NULL OR p_tariff_id IS NULL
     OR p_period_label IS NULL OR length(btrim(p_period_label)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'invoice request is incomplete' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.sports_tenants t
       WHERE t.id = p_tenant_id AND t.status = 'active'
     )
     OR NOT private.has_active_tenant_role(p_tenant_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'invoice creation is not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id = p_member_id AND sm.tenant_id = p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'member was not found in this organization' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.status <> 'active' THEN
    IF v_member.status <> 'inactive' OR v_member.identity_review_status <> 'verified'
       OR NOT EXISTS (
         SELECT 1 FROM public.sports_member_identity_documents d
         WHERE d.tenant_id = p_tenant_id AND d.member_id = p_member_id
           AND d.document_type IN ('national_id','birth_certificate')
           AND d.review_status = 'approved'
       ) THEN
      RAISE EXCEPTION 'inactive member identity and documents must be verified before invoicing'
        USING ERRCODE = '22023';
    END IF;
    IF (
      EXISTS (
        SELECT 1 FROM public.sports_public_inquiries i
        WHERE i.tenant_id = p_tenant_id AND i.created_member_id = p_member_id AND i.is_minor = true
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_member_private mp
        WHERE mp.tenant_id = p_tenant_id AND mp.member_id = p_member_id
          AND mp.birth_date IS NOT NULL
          AND date_part('year', age(current_date, mp.birth_date)) < 18
      )
    ) AND (
      NOT EXISTS (
        SELECT 1 FROM public.sports_member_identity_documents d
        WHERE d.tenant_id = p_tenant_id AND d.member_id = p_member_id
          AND d.document_type = 'guardian_consent' AND d.review_status = 'approved'
      )
      OR EXISTS (
        SELECT 1 FROM public.sports_public_inquiries i
        WHERE i.tenant_id = p_tenant_id AND i.created_member_id = p_member_id
          AND i.is_minor = true AND i.guardian_consent IS NOT TRUE
      )
    ) THEN
      RAISE EXCEPTION 'approved guardian consent is required before invoicing a minor'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT t.amount, t.currency INTO v_amount, v_currency
  FROM public.sports_dues_tariffs t
  WHERE t.id = p_tariff_id AND t.tenant_id = p_tenant_id AND t.status = 'active';
  IF NOT FOUND OR v_amount IS NULL OR v_currency IS NULL THEN
    RAISE EXCEPTION 'an active, fully configured official tariff is required' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.sports_member_dues_invoices(
    tenant_id, member_id, tariff_id, period_label, amount, currency,
    due_date, status, issued_by, issued_at, created_at, updated_at
  ) VALUES (
    p_tenant_id, p_member_id, p_tariff_id, btrim(p_period_label), v_amount, v_currency,
    p_due_date, 'issued', auth.uid(), now(), now(), now()
  ) RETURNING id INTO v_invoice_id;

  RETURN QUERY
  SELECT i.id, i.member_id, i.tariff_id, i.period_label, i.amount, i.currency,
         i.due_date, i.status, i.issued_at
  FROM public.sports_member_dues_invoices i
  WHERE i.id = v_invoice_id AND i.tenant_id = p_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.review_sports_member_identity(
  p_member_id uuid,
  p_tenant_id uuid,
  p_review_status text,
  p_note text DEFAULT NULL,
  p_activate boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
  v_activated boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE='42501';
  END IF;
  IF p_review_status IS NULL OR p_review_status NOT IN ('pending','verified','needs_info','rejected') THEN
    RAISE EXCEPTION 'invalid identity review status' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN
    RAISE EXCEPTION 'review note too long' USING ERRCODE='22023';
  END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id=p_member_id AND sm.tenant_id=p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id=sm.tenant_id AND tm.user_id=auth.uid()
        AND tm.status='active' AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002';
  END IF;

  IF coalesce(p_activate,false) AND p_review_status <> 'verified' THEN
    RAISE EXCEPTION 'identity must be verified before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND v_member.status <> 'inactive' THEN
    RAISE EXCEPTION 'only an inactive member can be activated through this workflow' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id=p_tenant_id AND d.member_id=p_member_id
      AND d.document_type IN ('national_id','birth_certificate')
      AND d.review_status='approved'
  ) THEN
    RAISE EXCEPTION 'an approved identity document is required before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND (
    EXISTS (
      SELECT 1 FROM public.sports_public_inquiries i
      WHERE i.tenant_id=p_tenant_id AND i.created_member_id=p_member_id AND i.is_minor=true
    )
    OR EXISTS (
      SELECT 1 FROM public.sports_member_private mp
      WHERE mp.tenant_id=p_tenant_id AND mp.member_id=p_member_id
        AND mp.birth_date IS NOT NULL
        AND date_part('year', age(current_date, mp.birth_date)) < 18
    )
  ) AND NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id=p_tenant_id AND d.member_id=p_member_id
      AND d.document_type='guardian_consent' AND d.review_status='approved'
  ) THEN
    RAISE EXCEPTION 'approved guardian consent document is required for a minor' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND EXISTS (
    SELECT 1 FROM public.sports_public_inquiries i
    WHERE i.tenant_id=p_tenant_id AND i.created_member_id=p_member_id
      AND i.is_minor=true AND i.guardian_consent IS NOT TRUE
  ) THEN
    RAISE EXCEPTION 'guardian consent is required before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND NOT EXISTS (
    SELECT 1 FROM public.sports_member_dues_invoices i
    WHERE i.tenant_id=p_tenant_id AND i.member_id=p_member_id AND i.status='paid'
      AND i.paid_at IS NOT NULL AND nullif(btrim(i.receipt_reference),'') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'verified membership dues payment and receipt are required before activation'
      USING ERRCODE='22023';
  END IF;

  UPDATE public.sports_members
  SET identity_review_status=p_review_status,
      identity_review_note=v_note,
      identity_reviewed_at=now(),
      identity_reviewed_by=auth.uid(),
      status=CASE WHEN coalesce(p_activate,false) THEN 'active' ELSE status END,
      membership_activated_at=CASE WHEN coalesce(p_activate,false) THEN now() ELSE membership_activated_at END,
      membership_activated_by=CASE WHEN coalesce(p_activate,false) THEN auth.uid() ELSE membership_activated_by END
  WHERE id=p_member_id AND tenant_id=v_member.tenant_id;

  v_activated := coalesce(p_activate,false);
  INSERT INTO public.sports_member_identity_decisions
    (tenant_id,member_id,actor_id,from_review_status,to_review_status,
     from_member_status,to_member_status,activated,note)
  VALUES
    (v_member.tenant_id,p_member_id,auth.uid(),v_member.identity_review_status,
     p_review_status,v_member.status,
     CASE WHEN v_activated THEN 'active' ELSE v_member.status END,
     v_activated,v_note);

  RETURN jsonb_build_object(
    'member_id',p_member_id,
    'identity_review_status',p_review_status,
    'status',CASE WHEN v_activated THEN 'active' ELSE v_member.status END,
    'activated',v_activated
  );
END;
$$;
REVOKE ALL ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean)
  TO authenticated;

COMMIT;
