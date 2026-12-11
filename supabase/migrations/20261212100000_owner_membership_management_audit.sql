-- Owner-only membership administration with transactional audit history.
-- This migration is additive and does not modify existing membership rows.

DROP POLICY IF EXISTS sports_tenant_memberships_update_admin ON public.sports_tenant_memberships;
CREATE POLICY sports_tenant_memberships_update_owner
ON public.sports_tenant_memberships
FOR UPDATE TO authenticated
USING (
  (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner']::text[]))
)
WITH CHECK (
  (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner']::text[]))
);

CREATE TABLE IF NOT EXISTS public.sports_tenant_membership_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL REFERENCES public.sports_tenant_memberships(id) ON DELETE RESTRICT,
  target_user_id uuid NOT NULL,
  actor_user_id uuid,
  action text NOT NULL CHECK (action IN ('role_changed', 'suspended', 'reactivated')),
  old_role text NOT NULL,
  new_role text NOT NULL,
  old_status text NOT NULL,
  new_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sports_tenant_membership_audit_tenant_created_idx
  ON public.sports_tenant_membership_audit(tenant_id, created_at DESC);

ALTER TABLE public.sports_tenant_membership_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_tenant_membership_audit FROM anon, authenticated;
GRANT SELECT ON public.sports_tenant_membership_audit TO authenticated;

DROP POLICY IF EXISTS sports_tenant_membership_audit_owner_read
  ON public.sports_tenant_membership_audit;
CREATE POLICY sports_tenant_membership_audit_owner_read
ON public.sports_tenant_membership_audit
FOR SELECT TO authenticated
USING (
  (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner']::text[]))
);

CREATE OR REPLACE FUNCTION public.audit_sports_tenant_membership_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_action text;
BEGIN
  IF NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    v_action := 'role_changed';
  ELSIF NEW.status = 'suspended' AND OLD.status <> 'suspended' THEN
    v_action := 'suspended';
  ELSE
    v_action := 'reactivated';
  END IF;

  INSERT INTO public.sports_tenant_membership_audit
    (tenant_id, membership_id, target_user_id, actor_user_id, action,
     old_role, new_role, old_status, new_status)
  VALUES
    (NEW.tenant_id, NEW.id, NEW.user_id, auth.uid(), v_action,
     OLD.role, NEW.role, OLD.status, NEW.status);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_sports_tenant_membership_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_tenant_membership_audit_after_update
  ON public.sports_tenant_memberships;
CREATE TRIGGER sports_tenant_membership_audit_after_update
AFTER UPDATE OF role, status ON public.sports_tenant_memberships
FOR EACH ROW
EXECUTE FUNCTION public.audit_sports_tenant_membership_change();
