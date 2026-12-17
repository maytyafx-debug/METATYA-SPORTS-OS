-- Preserve the canonical sport reference from a public inquiry in its created member file.
-- Add the Ilam shooting federation's sport to the shared catalogue without changing tenants.
BEGIN;

INSERT INTO public.sports_catalogue (code, name_fa, name_en, kind, sort_order)
VALUES ('shooting', 'تیراندازی', 'Shooting', 'sport', 30)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.sports_catalogue_aliases (catalogue_id, alias_normalized, alias_display)
SELECT c.id, a.alias_normalized, a.alias_display
FROM public.sports_catalogue c
JOIN (VALUES
  ('shooting', 'shooting', 'shooting'),
  ('shooting', 'sport shooting', 'sport shooting'),
  ('shooting', 'تیراندازی', 'تیراندازی'),
  ('shooting', 'تیراندازی ورزشی', 'تیراندازی ورزشی')
) AS a(code, alias_normalized, alias_display) ON a.code = c.code
ON CONFLICT (alias_normalized) DO NOTHING;

-- The review RPC is SECURITY INVOKER. Extend its narrow column grant only for
-- the existing nullable canonical reference; do not grant table-wide writes.
GRANT INSERT (tenant_id, full_name, sport_type, status, sport_catalogue_id)
  ON public.sports_members TO authenticated;

CREATE OR REPLACE FUNCTION public.review_sports_public_inquiry(
  p_inquiry_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_inquiry public.sports_public_inquiries%ROWTYPE;
  v_member_id uuid;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('under_review', 'needs_info', 'approved', 'rejected', 'closed') THEN
    RAISE EXCEPTION 'invalid inquiry decision' USING ERRCODE = '22023';
  END IF;

  IF length(coalesce(v_note, '')) > 1000 THEN
    RAISE EXCEPTION 'review note too long' USING ERRCODE = '22023';
  END IF;

  SELECT i.*
    INTO v_inquiry
  FROM public.sports_public_inquiries i
  WHERE i.id = p_inquiry_id
    AND EXISTS (
      SELECT 1
      FROM public.sports_tenant_memberships manager
      WHERE manager.tenant_id = i.tenant_id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.status = 'active'
        AND manager.role IN ('owner', 'admin')
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found or access denied' USING ERRCODE = 'P0002';
  END IF;

  IF v_inquiry.status = p_status THEN
    RETURN jsonb_build_object(
      'inquiry_id', v_inquiry.id,
      'status', v_inquiry.status,
      'member_id', v_inquiry.created_member_id,
      'idempotent', true
    );
  END IF;

  IF v_inquiry.status = 'pending' THEN
    IF p_status NOT IN ('under_review', 'needs_info', 'approved', 'rejected', 'closed') THEN
      RAISE EXCEPTION 'invalid status transition' USING ERRCODE = '22023';
    END IF;
  ELSIF v_inquiry.status IN ('under_review', 'needs_info') THEN
    IF p_status NOT IN ('under_review', 'needs_info', 'approved', 'rejected', 'closed') THEN
      RAISE EXCEPTION 'invalid status transition' USING ERRCODE = '22023';
    END IF;
  ELSIF v_inquiry.status IN ('approved', 'rejected') THEN
    IF p_status <> 'closed' THEN
      RAISE EXCEPTION 'terminal inquiry status can only be closed' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'closed inquiry cannot be changed' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'approved' AND v_inquiry.created_member_id IS NULL THEN
    INSERT INTO public.sports_members (
      tenant_id, full_name, sport_type, status, sport_catalogue_id
    ) VALUES (
      v_inquiry.tenant_id,
      v_inquiry.applicant_name,
      v_inquiry.sport_type,
      'inactive',
      v_inquiry.sport_catalogue_id
    )
    RETURNING id INTO v_member_id;
  ELSE
    v_member_id := v_inquiry.created_member_id;
  END IF;

  UPDATE public.sports_public_inquiries
  SET status = p_status,
      reviewed_at = now(),
      reviewed_by = (SELECT auth.uid()),
      review_note = v_note,
      created_member_id = coalesce(v_member_id, created_member_id)
  WHERE id = v_inquiry.id
    AND tenant_id = v_inquiry.tenant_id;

  INSERT INTO public.sports_public_inquiry_decisions (
    tenant_id, inquiry_id, actor_id, from_status, to_status, note, created_member_id
  ) VALUES (
    v_inquiry.tenant_id, v_inquiry.id, (SELECT auth.uid()),
    v_inquiry.status, p_status, v_note, v_member_id
  );

  RETURN jsonb_build_object(
    'inquiry_id', v_inquiry.id,
    'status', p_status,
    'member_id', v_member_id,
    'idempotent', false
  );
END;
$$;

COMMIT;
