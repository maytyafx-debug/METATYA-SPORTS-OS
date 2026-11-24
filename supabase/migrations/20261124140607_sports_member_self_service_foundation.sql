-- Athlete self-service foundation: administrator-controlled account linking and renewal requests.
-- Application migration only; do not apply to a live database without explicit approval.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_member_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  linked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_member_accounts_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT sports_member_accounts_member_unique UNIQUE (tenant_id, member_id),
  CONSTRAINT sports_member_accounts_user_unique UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS sports_member_accounts_user_idx
  ON public.sports_member_accounts(user_id, tenant_id);

CREATE TABLE IF NOT EXISTS public.sports_membership_renewal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT sports_membership_renewal_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS sports_membership_renewals_member_created_idx
  ON public.sports_membership_renewal_requests(tenant_id, member_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS sports_membership_renewals_one_open_idx
  ON public.sports_membership_renewal_requests(tenant_id, member_id)
  WHERE status IN ('pending', 'under_review');

ALTER TABLE public.sports_member_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_membership_renewal_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
  public.sports_member_accounts,
  public.sports_membership_renewal_requests
FROM PUBLIC, anon, authenticated;

CREATE POLICY sports_member_accounts_select_self_or_admin
ON public.sports_member_accounts FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_member_accounts.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);

CREATE POLICY sports_member_accounts_insert_admin
ON public.sports_member_accounts FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_member_accounts.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships target
    WHERE target.tenant_id = sports_member_accounts.tenant_id
      AND target.user_id = sports_member_accounts.user_id
      AND target.status = 'active'
      AND target.role = 'member'
  )
);

CREATE POLICY sports_renewals_select_self_or_admin
ON public.sports_membership_renewal_requests FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_membership_renewal_requests.tenant_id
      AND a.member_id = sports_membership_renewal_requests.member_id
      AND a.user_id = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_membership_renewal_requests.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);

CREATE POLICY sports_renewals_insert_linked_member
ON public.sports_membership_renewal_requests FOR INSERT TO authenticated
WITH CHECK (
  requested_by = (SELECT auth.uid())
  AND status = 'pending'
  AND reviewed_at IS NULL
  AND reviewed_by IS NULL
  AND EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_membership_renewal_requests.tenant_id
      AND a.member_id = sports_membership_renewal_requests.member_id
      AND a.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY sports_renewals_update_admin
ON public.sports_membership_renewal_requests FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_membership_renewal_requests.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_membership_renewal_requests.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON public.sports_member_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_membership_renewal_requests TO authenticated;

COMMIT;
