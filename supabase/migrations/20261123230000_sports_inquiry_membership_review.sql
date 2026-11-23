-- Controlled public inquiry review and idempotent member-file creation.
-- Migration source only. Never apply to a live database without separate explicit approval.
BEGIN;

ALTER TABLE public.sports_public_inquiries
  DROP CONSTRAINT IF EXISTS sports_public_inquiries_status_check;

ALTER TABLE public.sports_public_inquiries
  ADD CONSTRAINT sports_public_inquiries_status_check
  CHECK (status IN ('pending', 'under_review', 'needs_info', 'approved', 'rejected', 'closed'));

ALTER TABLE public.sports_public_inquiries
  ADD COLUMN IF NOT EXISTS review_note text
    CHECK (review_note IS NULL OR length(review_note) <= 1000),
  ADD COLUMN IF NOT EXISTS created_member_id uuid
    REFERENCES public.sports_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sports_public_inquiries_created_member_idx
  ON public.sports_public_inquiries(tenant_id, created_member_id)
  WHERE created_member_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sports_public_inquiry_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  inquiry_id uuid NOT NULL REFERENCES public.sports_public_inquiries(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_status text NOT NULL,
  to_status text NOT NULL CHECK (to_status IN ('pending', 'under_review', 'needs_info', 'approved', 'rejected', 'closed')),
  note text CHECK (note IS NULL OR length(note) <= 1000),
  created_member_id uuid REFERENCES public.sports_members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sports_public_inquiry_decisions_tenant_inquiry_idx
  ON public.sports_public_inquiry_decisions(tenant_id, inquiry_id, created_at DESC);

ALTER TABLE public.sports_public_inquiry_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.sports_public_inquiry_decisions FROM PUBLIC, anon, authenticated;

CREATE POLICY sports_public_inquiry_decisions_select_admin
ON public.sports_public_inquiry_decisions FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_inquiry_decisions.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active'
    AND m.role IN ('owner', 'admin')
));

CREATE POLICY sports_public_inquiry_decisions_insert_admin
ON public.sports_public_inquiry_decisions FOR INSERT TO authenticated
WITH CHECK (
  actor_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_public_inquiry_decisions.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);

GRANT SELECT, INSERT ON public.sports_public_inquiry_decisions TO authenticated;
GRANT SELECT ON public.sports_public_inquiries TO authenticated;
REVOKE UPDATE ON public.sports_public_inquiries FROM authenticated;
GRANT UPDATE (status, reviewed_at, reviewed_by, review_note, created_member_id)
  ON public.sports_public_inquiries TO authenticated;

-- SECURITY INVOKER review RPC inserts a minimal, inactive member file.
-- Grant only the non-sensitive columns required by that INSERT; RLS still
-- restricts rows to the caller's authorized tenant and member-management role.
GRANT INSERT (tenant_id, full_name, sport_type, status)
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
      tenant_id, full_name, sport_type, status
    ) VALUES (
      v_inquiry.tenant_id, v_inquiry.applicant_name, v_inquiry.sport_type, 'inactive'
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

REVOKE ALL ON FUNCTION public.review_sports_public_inquiry(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_sports_public_inquiry(uuid, text, text)
  TO authenticated;

COMMIT;
