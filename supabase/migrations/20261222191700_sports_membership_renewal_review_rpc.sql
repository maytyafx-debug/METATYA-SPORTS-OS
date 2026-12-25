-- Complete the membership renewal review path used by the RC API.
-- This migration is additive and tenant-scoped. It is NOT applied to any database by this commit.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS membership_expires_at date;

ALTER TABLE public.sports_membership_renewal_requests
  ADD COLUMN IF NOT EXISTS review_note text;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'sports_membership_renewal_review_note_length'
      AND conrelid = 'public.sports_membership_renewal_requests'::regclass
  ) THEN
    ALTER TABLE public.sports_membership_renewal_requests
      ADD CONSTRAINT sports_membership_renewal_review_note_length
      CHECK (review_note IS NULL OR char_length(review_note) <= 1000);
  END IF;
END;
$constraint$;

-- Renewal decisions must pass through the audited SECURITY DEFINER RPC below.
DROP POLICY IF EXISTS sports_renewals_update_admin
  ON public.sports_membership_renewal_requests;
REVOKE UPDATE ON TABLE public.sports_membership_renewal_requests
  FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (membership_expires_at) ON TABLE public.sports_members
  FROM PUBLIC, anon, authenticated;

-- Linked members may create pending requests only; review metadata is server-owned.
DROP POLICY IF EXISTS sports_renewals_insert_linked_member
  ON public.sports_membership_renewal_requests;
CREATE POLICY sports_renewals_insert_linked_member
ON public.sports_membership_renewal_requests FOR INSERT TO authenticated
WITH CHECK (
  requested_by = (SELECT auth.uid())
  AND status = 'pending'
  AND reviewed_at IS NULL
  AND reviewed_by IS NULL
  AND review_note IS NULL
  AND EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_membership_renewal_requests.tenant_id
      AND a.member_id = sports_membership_renewal_requests.member_id
      AND a.user_id = (SELECT auth.uid())
  )
);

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
SET search_path = pg_catalog
AS $renewal_review$
DECLARE
  v_request public.sports_membership_renewal_requests%ROWTYPE;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_tenant_id IS NULL OR p_request_id IS NULL
     OR p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'invalid renewal decision or tenant' USING ERRCODE = '22023';
  END IF;

  IF char_length(coalesce(v_note, '')) > 1000 THEN
    RAISE EXCEPTION 'review note too long' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approved' THEN
    IF p_membership_expires_at IS NULL
       OR p_membership_expires_at < current_date THEN
      RAISE EXCEPTION 'a valid non-expired membership date is required' USING ERRCODE = '22023';
    END IF;
  ELSIF p_membership_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'expiry date must be omitted when rejecting a renewal' USING ERRCODE = '22023';
  END IF;

  SELECT request_row.* INTO v_request
  FROM public.sports_membership_renewal_requests AS request_row
  WHERE request_row.id = p_request_id
    AND request_row.tenant_id = p_tenant_id
    AND EXISTS (
      SELECT 1
      FROM public.sports_tenant_memberships AS manager
      WHERE manager.tenant_id = request_row.tenant_id
        AND manager.user_id = auth.uid()
        AND manager.status = 'active'
        AND manager.role IN ('owner', 'admin')
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'request not found or access denied' USING ERRCODE = 'P0002';
  END IF;

  IF v_request.status NOT IN ('pending', 'under_review') THEN
    RAISE EXCEPTION 'request has already been decided' USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'approved' THEN
    UPDATE public.sports_members
    SET membership_expires_at = p_membership_expires_at,
        change_reason = 'تمدید عضویت بر اساس درخواست ' || p_request_id::text
    WHERE id = v_request.member_id
      AND tenant_id = p_tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'member not found in tenant' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  UPDATE public.sports_membership_renewal_requests
  SET status = p_decision,
      review_note = v_note,
      reviewed_at = now(),
      reviewed_by = auth.uid()
  WHERE id = v_request.id
    AND tenant_id = p_tenant_id;

  RETURN jsonb_build_object(
    'request_id', v_request.id,
    'member_id', v_request.member_id,
    'status', p_decision,
    'review_note', v_note,
    'membership_expires_at', CASE
      WHEN p_decision = 'approved' THEN p_membership_expires_at
      ELSE NULL
    END
  );
END;
$renewal_review$;

REVOKE ALL ON FUNCTION public.review_sports_membership_renewal(uuid, uuid, text, text, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_sports_membership_renewal(uuid, uuid, text, text, date)
  TO authenticated;

COMMIT;
