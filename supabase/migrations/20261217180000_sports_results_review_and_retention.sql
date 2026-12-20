BEGIN;

-- Add an explicit review gate before public result publication.
ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_reason text;

-- Previously published rows were already visible through the manager-controlled
-- publication path. Preserve that state as approved without inventing reviewer data.
UPDATE public.sports_results
SET approval_status = 'approved',
    reviewed_at = COALESCE(reviewed_at, published_at),
    reviewed_by = COALESCE(reviewed_by, published_by)
WHERE is_public = true AND approval_status <> 'approved';

ALTER TABLE public.sports_results
  DROP CONSTRAINT IF EXISTS sports_results_approval_status_check,
  ADD CONSTRAINT sports_results_approval_status_check
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  DROP CONSTRAINT IF EXISTS sports_results_publication_requires_approval,
  ADD CONSTRAINT sports_results_publication_requires_approval
    CHECK (is_public = false OR approval_status = 'approved');

-- Results are historical records. Archiving/cancelling a member or event must
-- not cascade-delete the associated result row or its audit trail.
ALTER TABLE public.sports_results
  DROP CONSTRAINT IF EXISTS sports_results_event_id_tenant_id_fkey,
  ADD CONSTRAINT sports_results_event_id_tenant_id_fkey
    FOREIGN KEY (event_id, tenant_id)
    REFERENCES public.sports_events(id, tenant_id) ON DELETE RESTRICT,
  DROP CONSTRAINT IF EXISTS sports_results_member_id_tenant_id_fkey,
  ADD CONSTRAINT sports_results_member_id_tenant_id_fkey
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS sports_results_review_queue_idx
  ON public.sports_results (tenant_id, approval_status, created_at DESC)
  WHERE status = 'active';

-- Expose only the review metadata required by the authenticated admin UI.
GRANT SELECT (approval_status, reviewed_at, reviewed_by, review_reason)
  ON public.sports_results TO authenticated;
GRANT UPDATE (approval_status, reviewed_at, reviewed_by, review_reason)
  ON public.sports_results TO authenticated;

COMMIT;
