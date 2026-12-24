-- Forward-only compatibility patch for installations where the historical source migrations
-- are already recorded. Preserve the original migration ledger and apply the revised routines once.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS change_reason text;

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

CREATE OR REPLACE FUNCTION private.can_read_public_sports_honor_image(p_path text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $private_honor_image_guard$
DECLARE
  v_allowed boolean := false;
  v_legacy_allowed boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_path=p_path AND t.status='active' AND h.is_public=true
      AND h.is_archived=false AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND ((h.subject_name IS NULL AND h.recipient_display IS NULL) OR h.consent_status='approved')
      AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
  ) INTO v_allowed;

  -- Retain compatibility with installations that still have the legacy table,
  -- without making a clean migration replay depend on that optional relation.
  IF to_regclass('public.sports_hall_of_fame') IS NOT NULL THEN
    EXECUTE $legacy$
      SELECT EXISTS (
        SELECT 1 FROM public.sports_hall_of_fame h
        JOIN public.sports_tenants t ON t.id=h.tenant_id
        WHERE h.image_url=$1 AND t.status='active' AND h.status='approved'
          AND h.consent_status='approved' AND (NOT h.minor_subject OR h.guardian_consent_confirmed)
      )
    $legacy$ INTO v_legacy_allowed USING p_path;
  END IF;

  RETURN v_allowed OR v_legacy_allowed;
END;
$private_honor_image_guard$;

CREATE OR REPLACE FUNCTION public.review_sports_member_record_change_request(
  p_request_id uuid, p_tenant_id uuid, p_decision text, p_note text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $member_record_review$
DECLARE
  v_request public.sports_member_record_change_requests%ROWTYPE;
  v_value jsonb;
  v_text text;
  v_note text := nullif(trim(coalesce(p_note,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approved','rejected','needs_info') THEN
    RAISE EXCEPTION 'invalid record correction decision' USING ERRCODE='22023';
  END IF;
  IF char_length(coalesce(v_note,'')) > 1000 THEN RAISE EXCEPTION 'review note too long' USING ERRCODE='22023'; END IF;
  SELECT r.* INTO v_request FROM public.sports_member_record_change_requests r
  WHERE r.id=p_request_id AND r.tenant_id=p_tenant_id
    AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id=r.tenant_id AND tm.user_id=auth.uid()
        AND tm.status='active' AND tm.role IN ('owner','admin'))
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found or access denied' USING ERRCODE='P0002'; END IF;
  IF v_request.status NOT IN ('pending','needs_info') THEN
    RAISE EXCEPTION 'request is already finalized' USING ERRCODE='22023';
  END IF;

  IF p_decision='approved' THEN
    v_value := v_request.requested_value->'value';
    v_text := v_value #>> '{}';
    IF v_request.target_type='profile' THEN
      IF v_request.target_id <> v_request.member_id THEN RAISE EXCEPTION 'invalid profile target' USING ERRCODE='22023'; END IF;
      IF v_request.field_name='full_name' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 150 THEN
        UPDATE public.sports_members SET full_name=btrim(v_text),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='sport_type' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET sport_type=btrim(v_text),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSIF v_request.field_name='category' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 100 THEN
        UPDATE public.sports_members SET category=btrim(v_text),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
      ELSE RAISE EXCEPTION 'invalid profile correction value' USING ERRCODE='22023'; END IF;
    ELSIF v_request.target_type='honor' THEN
      IF v_request.field_name='title' AND char_length(btrim(coalesce(v_text,''))) BETWEEN 2 AND 200 THEN
        UPDATE public.sports_honors SET title=btrim(v_text),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='competition_name' AND char_length(coalesce(v_text,'')) <= 200 THEN
        UPDATE public.sports_honors SET competition_name=nullif(btrim(v_text),''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_year' AND v_text ~ '^[0-9]{4}$' AND v_text::integer BETWEEN 1900 AND 2200 THEN
        UPDATE public.sports_honors SET achievement_year=v_text::integer,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='achievement_level' AND (v_text IS NULL OR v_text IN ('local','provincial','national','international')) THEN
        UPDATE public.sports_honors SET achievement_level=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='medal_type' AND (v_text IS NULL OR v_text IN ('gold','silver','bronze')) THEN
        UPDATE public.sports_honors SET medal_type=v_text,updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSIF v_request.field_name='description' AND char_length(coalesce(v_text,'')) <= 3000 THEN
        UPDATE public.sports_honors SET description=nullif(v_text,''),updated_at=now()
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id;
      ELSE RAISE EXCEPTION 'invalid honor correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'honor target not found' USING ERRCODE='P0002'; END IF;
    ELSIF v_request.target_type='result' THEN
      IF v_request.field_name='rank' AND v_text ~ '^[0-9]{1,3}$' AND v_text::integer BETWEEN 1 AND 999 THEN
        UPDATE public.sports_results SET rank=v_text::integer,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='score' AND v_text ~ '^[0-9]{1,8}(\.[0-9]{1,4})?$' THEN
        UPDATE public.sports_results SET score=v_text::numeric,change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSIF v_request.field_name='notes' AND char_length(coalesce(v_text,'')) <= 1000 THEN
        UPDATE public.sports_results SET notes=nullif(v_text,''),change_reason='اصلاح بر اساس درخواست ورزشکار '||p_request_id::text
        WHERE id=v_request.target_id AND tenant_id=p_tenant_id AND member_id=v_request.member_id AND status='active';
      ELSE RAISE EXCEPTION 'invalid result correction value' USING ERRCODE='22023'; END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'result target not found or not active' USING ERRCODE='P0002'; END IF;
    END IF;
  END IF;

  UPDATE public.sports_member_record_change_requests
  SET status=p_decision,review_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  WHERE id=p_request_id AND tenant_id=p_tenant_id;
  INSERT INTO public.sports_member_record_change_decisions
    (tenant_id,request_id,member_id,actor_id,from_status,to_status,note)
  VALUES (p_tenant_id,p_request_id,v_request.member_id,auth.uid(),v_request.status,p_decision,v_note);
  RETURN jsonb_build_object('request_id',p_request_id,'status',p_decision,'applied',p_decision='approved');
END;
$member_record_review$;
REVOKE ALL ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_member_record_change_request(uuid,uuid,text,text) TO authenticated;

COMMIT;
