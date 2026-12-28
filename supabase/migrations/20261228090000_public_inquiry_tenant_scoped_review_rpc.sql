-- Restore the tenant-scoped review RPC used by the public inquiry admin API.
-- The three-argument legacy overload remains untouched for compatibility.
-- Approval creates only an inactive member file; activation is a separate,
-- explicitly authorized identity-review workflow.
BEGIN;

CREATE OR REPLACE FUNCTION public.review_sports_public_inquiry(
  p_inquiry_id uuid,
  p_tenant_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_inquiry public.sports_public_inquiries%ROWTYPE;
  v_member_id uuid;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_tenant_id IS NULL OR p_status IS NULL
    OR p_status NOT IN ('under_review', 'needs_info', 'approved', 'rejected', 'closed') THEN
    RAISE EXCEPTION 'invalid inquiry decision or tenant' USING ERRCODE = '22023';
  END IF;

  IF char_length(coalesce(v_note, '')) > 1000 THEN
    RAISE EXCEPTION 'review note too long' USING ERRCODE = '22023';
  END IF;

  SELECT i.* INTO v_inquiry
  FROM public.sports_public_inquiries i
  WHERE i.id = p_inquiry_id
    AND i.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1
      FROM public.sports_tenant_memberships manager
      WHERE manager.tenant_id = i.tenant_id
        AND manager.user_id = auth.uid()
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
    INSERT INTO public.sports_members (tenant_id, full_name, sport_type, status)
    VALUES (v_inquiry.tenant_id, v_inquiry.applicant_name, v_inquiry.sport_type, 'inactive')
    RETURNING id INTO v_member_id;
  ELSE
    v_member_id := v_inquiry.created_member_id;
  END IF;

  UPDATE public.sports_public_inquiries
  SET status = p_status,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      review_note = v_note,
      created_member_id = coalesce(v_member_id, created_member_id)
  WHERE id = v_inquiry.id
    AND tenant_id = v_inquiry.tenant_id;

  INSERT INTO public.sports_public_inquiry_decisions (
    tenant_id, inquiry_id, actor_id, from_status, to_status, note, created_member_id
  ) VALUES (
    v_inquiry.tenant_id, v_inquiry.id, auth.uid(),
    v_inquiry.status, p_status, v_note, v_member_id
  );

  RETURN jsonb_build_object(
    'inquiry_id', v_inquiry.id,
    'status', p_status,
    'member_id', v_member_id,
    'idempotent', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.review_sports_public_inquiry(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_sports_public_inquiry(uuid, uuid, text, text)
  TO authenticated, service_role;

COMMIT;
