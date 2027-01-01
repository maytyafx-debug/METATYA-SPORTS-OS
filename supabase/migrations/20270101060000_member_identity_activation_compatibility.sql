-- Compatibility repair for the live Ilam tenant member workflow.
-- Adds the reason field expected by the API and aligns identity review with
-- the approved-document gate. Existing member and document rows are preserved.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS change_reason text;

GRANT UPDATE (change_reason) ON public.sports_members TO authenticated;

CREATE OR REPLACE FUNCTION public.set_sports_member_status(
  p_member_id uuid,
  p_tenant_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $status_fn$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE='42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('inactive','suspended') THEN
    RAISE EXCEPTION 'status must be inactive or suspended; activation requires identity review' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN
    RAISE EXCEPTION 'status note too long' USING ERRCODE='22023';
  END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id = p_member_id
    AND sm.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sm.tenant_id
        AND tm.user_id = auth.uid()
        AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002';
  END IF;

  IF v_member.status <> p_status THEN
    UPDATE public.sports_members
    SET status = p_status,
        change_reason = CASE WHEN char_length(coalesce(v_note,'')) >= 5 THEN v_note ELSE 'تغییر وضعیت عضویت' END
    WHERE id = p_member_id AND tenant_id = v_member.tenant_id;

    INSERT INTO public.sports_member_identity_decisions
      (tenant_id, member_id, actor_id, from_review_status, to_review_status,
       from_member_status, to_member_status, activated, note)
    VALUES
      (v_member.tenant_id, p_member_id, auth.uid(),
       v_member.identity_review_status, v_member.identity_review_status,
       v_member.status, p_status, false, v_note);
  END IF;

  RETURN jsonb_build_object('member_id', p_member_id, 'status', p_status);
END;
$status_fn$;
REVOKE ALL ON FUNCTION public.set_sports_member_status(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sports_member_status(uuid,uuid,text,text) TO authenticated;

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
SET search_path = pg_catalog
AS $member_identity_review$
DECLARE
  v_member public.sports_members%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
  v_activated boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_review_status IS NULL OR p_review_status NOT IN ('pending','verified','needs_info','rejected') THEN
    RAISE EXCEPTION 'invalid identity review status' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;

  SELECT sm.* INTO v_member
  FROM public.sports_members sm
  WHERE sm.id=p_member_id AND sm.tenant_id=p_tenant_id
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id=sm.tenant_id AND tm.user_id=auth.uid()
        AND tm.status='active' AND tm.role IN ('owner','admin')
    )
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member not found or access denied' USING ERRCODE='P0002'; END IF;

  IF coalesce(p_activate,false) AND p_review_status <> 'verified' THEN
    RAISE EXCEPTION 'identity must be verified before activation' USING ERRCODE='22023';
  END IF;
  IF coalesce(p_activate,false) AND v_member.status='active' THEN
    RAISE EXCEPTION 'member is already active' USING ERRCODE='23505';
  END IF;

  -- A manager cannot mark identity as verified or activate membership until
  -- an approved national ID or birth certificate is attached to this member.
  IF p_review_status='verified' AND NOT EXISTS (
    SELECT 1 FROM public.sports_member_identity_documents d
    WHERE d.tenant_id=p_tenant_id AND d.member_id=p_member_id
      AND d.document_type IN ('national_id','birth_certificate')
      AND d.review_status='approved'
  ) THEN
    RAISE EXCEPTION 'an approved identity document is required before identity verification' USING ERRCODE='22023';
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

  UPDATE public.sports_members
  SET identity_review_status=p_review_status,
      identity_review_note=v_note,
      identity_reviewed_at=now(),
      identity_reviewed_by=auth.uid(),
      status=CASE WHEN coalesce(p_activate,false) THEN 'active' ELSE status END,
      membership_activated_at=CASE WHEN coalesce(p_activate,false) THEN now() ELSE membership_activated_at END,
      membership_activated_by=CASE WHEN coalesce(p_activate,false) THEN auth.uid() ELSE membership_activated_by END,
      change_reason=CASE WHEN char_length(coalesce(v_note,'')) >= 5 THEN v_note ELSE 'بررسی هویت و فعال‌سازی عضویت' END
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
$member_identity_review$;
REVOKE ALL ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_identity(uuid,uuid,text,text,boolean) TO authenticated;

COMMIT;
