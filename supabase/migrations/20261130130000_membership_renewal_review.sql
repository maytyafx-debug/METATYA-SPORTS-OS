-- Membership renewal review: explicit validity date, server-side authorization and immutable audit.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS membership_expires_at date;

ALTER TABLE public.sports_membership_renewal_requests
  ADD COLUMN IF NOT EXISTS review_note text;

DO $renewal_note_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='sports_membership_renewal_review_note_check'
      AND conrelid='public.sports_membership_renewal_requests'::regclass
  ) THEN
    ALTER TABLE public.sports_membership_renewal_requests
      ADD CONSTRAINT sports_membership_renewal_review_note_check
      CHECK (review_note IS NULL OR length(review_note) <= 1000);
  END IF;
END $renewal_note_constraint$;

CREATE TABLE IF NOT EXISTS public.sports_membership_renewal_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.sports_membership_renewal_requests(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL,
  to_status text NOT NULL CHECK (to_status IN ('approved','rejected')),
  review_note text CHECK (review_note IS NULL OR length(review_note) <= 1000),
  membership_expires_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_membership_renewal_audit_member_fk
    FOREIGN KEY (member_id,tenant_id)
    REFERENCES public.sports_members(id,tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_membership_renewal_audit_history_idx
  ON public.sports_membership_renewal_audit(tenant_id,request_id,created_at DESC);

ALTER TABLE public.sports_membership_renewal_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_membership_renewal_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_membership_renewal_audit_service_read
  ON public.sports_membership_renewal_audit;
CREATE POLICY sports_membership_renewal_audit_service_read
  ON public.sports_membership_renewal_audit
  FOR SELECT TO service_role USING (true);
REVOKE ALL ON public.sports_membership_renewal_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sports_membership_renewal_audit TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_sports_membership_renewal_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $renewal_review_guard$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.member_id IS DISTINCT FROM OLD.member_id
     OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'renewal request identity and applicant note are immutable' USING ERRCODE='23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status NOT IN ('pending','under_review')
       OR NEW.status NOT IN ('approved','rejected')
       OR NEW.reviewed_by IS DISTINCT FROM auth.uid()
       OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'invalid renewal decision or reviewer attribution' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.review_note IS DISTINCT FROM OLD.review_note
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
    RAISE EXCEPTION 'renewal review metadata can only change with a final decision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$renewal_review_guard$;

DROP TRIGGER IF EXISTS sports_membership_renewal_review_guard
  ON public.sports_membership_renewal_requests;
CREATE TRIGGER sports_membership_renewal_review_guard
BEFORE UPDATE ON public.sports_membership_renewal_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_sports_membership_renewal_review();
REVOKE ALL ON FUNCTION public.enforce_sports_membership_renewal_review() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.audit_sports_membership_renewal_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $renewal_audit$
BEGIN
  INSERT INTO public.sports_membership_renewal_audit(
    tenant_id,request_id,member_id,actor_id,from_status,to_status,review_note,membership_expires_at
  ) VALUES (
    NEW.tenant_id,NEW.id,NEW.member_id,auth.uid(),OLD.status,NEW.status,NEW.review_note,
    CASE WHEN NEW.status='approved' THEN
      (SELECT membership_expires_at FROM public.sports_members
       WHERE id=NEW.member_id AND tenant_id=NEW.tenant_id)
    ELSE NULL END
  );
  RETURN NEW;
END;
$renewal_audit$;

DROP TRIGGER IF EXISTS sports_membership_renewal_review_audit
  ON public.sports_membership_renewal_requests;
CREATE TRIGGER sports_membership_renewal_review_audit
AFTER UPDATE OF status ON public.sports_membership_renewal_requests
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.audit_sports_membership_renewal_review();
REVOKE ALL ON FUNCTION public.audit_sports_membership_renewal_review() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.review_sports_membership_renewal(
  p_tenant_id uuid,
  p_request_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL,
  p_membership_expires_at date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
AS $review_renewal$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.sports_membership_renewal_requests%ROWTYPE;
  v_member public.sports_members%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE='42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected')
     OR (p_review_note IS NOT NULL AND length(btrim(p_review_note))>1000) THEN
    RAISE EXCEPTION 'invalid renewal decision input' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=p_tenant_id AND m.user_id=v_actor
      AND m.status='active' AND m.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'owner or admin role required' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_request
  FROM public.sports_membership_renewal_requests
  WHERE id=p_request_id AND tenant_id=p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'renewal request not found' USING ERRCODE='P0002'; END IF;
  IF v_request.status NOT IN ('pending','under_review') THEN
    RAISE EXCEPTION 'renewal request has already been decided' USING ERRCODE='23514';
  END IF;

  SELECT * INTO v_member
  FROM public.sports_members
  WHERE id=v_request.member_id AND tenant_id=p_tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member record not found' USING ERRCODE='P0002'; END IF;

  IF p_decision='approved' THEN
    IF p_membership_expires_at IS NULL
       OR p_membership_expires_at < CURRENT_DATE
       OR p_membership_expires_at <= coalesce(v_member.membership_expires_at,CURRENT_DATE) THEN
      RAISE EXCEPTION 'new membership expiry must be later than the current expiry date' USING ERRCODE='22023';
    END IF;
    UPDATE public.sports_members
      SET status='active',membership_expires_at=p_membership_expires_at
      WHERE id=v_request.member_id AND tenant_id=p_tenant_id;
  ELSIF p_membership_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'expiry date must only be supplied for approved renewals' USING ERRCODE='22023';
  END IF;

  UPDATE public.sports_membership_renewal_requests
    SET status=p_decision,
        review_note=nullif(btrim(p_review_note),''),
        reviewed_by=v_actor,
        reviewed_at=now()
    WHERE id=p_request_id AND tenant_id=p_tenant_id
    RETURNING * INTO v_request;

  RETURN jsonb_build_object(
    'id',v_request.id,
    'member_id',v_request.member_id,
    'status',v_request.status,
    'review_note',v_request.review_note,
    'reviewed_at',v_request.reviewed_at,
    'membership_expires_at',CASE WHEN p_decision='approved' THEN p_membership_expires_at ELSE NULL END
  );
END;
$review_renewal$;

REVOKE ALL ON FUNCTION public.review_sports_membership_renewal(uuid,uuid,text,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_sports_membership_renewal(uuid,uuid,text,text,date) TO authenticated;

-- Final decisions must go through the atomic SECURITY DEFINER RPC.
-- Direct table UPDATE would otherwise let managers mark a request approved
-- without updating the member's expiry date through the same transaction.
DROP POLICY IF EXISTS sports_renewals_update_admin
  ON public.sports_membership_renewal_requests;
REVOKE UPDATE ON TABLE public.sports_membership_renewal_requests FROM PUBLIC, anon, authenticated;

COMMIT;
