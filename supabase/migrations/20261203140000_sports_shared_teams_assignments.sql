-- Shared cross-sport teams and time-bounded team responsibility assignments.
-- Additive foundation; legacy sport-specific team records are preserved.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  sport_catalogue_id uuid NOT NULL REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 140),
  gender text NOT NULL DEFAULT 'mixed' CHECK (gender IN ('women','men','mixed')),
  age_group text CHECK (age_group IS NULL OR length(age_group) <= 50),
  season text CHECK (season IS NULL OR length(season) <= 30),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_teams_id_tenant_unique UNIQUE (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS sports_teams_tenant_sport_status_idx
  ON public.sports_teams(tenant_id, sport_catalogue_id, status, name);

CREATE TABLE IF NOT EXISTS public.sports_team_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  team_id uuid NOT NULL,
  member_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('head_coach','assistant_coach','team_manager','medical_staff','technical_staff')),
  starts_on date NOT NULL DEFAULT current_date,
  ends_on date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','cancelled')),
  notes text CHECK (notes IS NULL OR length(notes) <= 1000),
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_team_assignments_date_check CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT sports_team_assignments_team_fk FOREIGN KEY (team_id, tenant_id)
    REFERENCES public.sports_teams(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_team_assignments_member_fk FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_team_assignments_team_history_idx
  ON public.sports_team_assignments(tenant_id, team_id, starts_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_team_assignments_member_history_idx
  ON public.sports_team_assignments(tenant_id, member_id, starts_on DESC);
CREATE UNIQUE INDEX IF NOT EXISTS sports_team_assignments_single_lead_role_idx
  ON public.sports_team_assignments(tenant_id, team_id, role)
  WHERE status = 'active' AND ends_on IS NULL AND role IN ('head_coach','team_manager');

CREATE TABLE IF NOT EXISTS public.sports_team_assignment_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  assignment_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('assigned','ended','cancelled')),
  before_data jsonb,
  after_data jsonb NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_team_assignment_audit_history_idx
  ON public.sports_team_assignment_audit(tenant_id, assignment_id, created_at DESC);

ALTER TABLE public.sports_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_teams FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignment_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignment_audit FORCE ROW LEVEL SECURITY;

CREATE POLICY sports_teams_manager_read ON public.sports_teams FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_teams.tenant_id
  AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
CREATE POLICY sports_teams_manager_insert ON public.sports_teams FOR INSERT TO authenticated
WITH CHECK (created_by=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id=sports_teams.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
CREATE POLICY sports_team_assignments_manager_read ON public.sports_team_assignments FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
  AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
CREATE POLICY sports_team_assignments_manager_insert ON public.sports_team_assignments FOR INSERT TO authenticated
WITH CHECK (assigned_by=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id=sports_team_assignments.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
CREATE POLICY sports_team_assignments_manager_update ON public.sports_team_assignments FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
  AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')))
WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
  AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
CREATE POLICY sports_team_assignment_audit_manager_read ON public.sports_team_assignment_audit FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignment_audit.tenant_id
  AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));

REVOKE ALL ON public.sports_teams, public.sports_team_assignments, public.sports_team_assignment_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_teams TO authenticated;
GRANT SELECT, INSERT ON public.sports_team_assignments TO authenticated;
GRANT UPDATE (ends_on,status,notes,updated_at) ON public.sports_team_assignments TO authenticated;
GRANT SELECT ON public.sports_team_assignment_audit TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_sports_team_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  v_role text;
BEGIN
  IF TG_OP='UPDATE' AND (
    NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.team_id IS DISTINCT FROM OLD.team_id OR
    NEW.member_id IS DISTINCT FROM OLD.member_id OR NEW.role IS DISTINCT FROM OLD.role OR
    NEW.starts_on IS DISTINCT FROM OLD.starts_on OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
  ) THEN
    RAISE EXCEPTION 'team assignment identity is immutable; close and create a new assignment' USING ERRCODE='23514';
  END IF;
  IF NEW.role IN ('head_coach','assistant_coach') AND NEW.status='active' THEN
    SELECT professional_status INTO v_role FROM public.sports_coach_profiles
      WHERE tenant_id=NEW.tenant_id AND member_id=NEW.member_id;
    IF v_role IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'an active coach profile is required for coaching assignments' USING ERRCODE='23514';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sports_team_assignments a
    WHERE a.tenant_id=NEW.tenant_id AND a.team_id=NEW.team_id AND a.member_id=NEW.member_id
      AND a.role=NEW.role AND a.status='active'
      AND (TG_OP='INSERT' OR a.id<>NEW.id)
      AND daterange(a.starts_on, COALESCE(a.ends_on + 1, 'infinity'::date), '[)')
          && daterange(NEW.starts_on, COALESCE(NEW.ends_on + 1, 'infinity'::date), '[)')
  ) THEN
    RAISE EXCEPTION 'overlapping assignment for the same team member and role' USING ERRCODE='23P01';
  END IF;
  IF NEW.role IN ('head_coach','team_manager') AND NEW.status='active' AND EXISTS (
    SELECT 1 FROM public.sports_team_assignments a
    WHERE a.tenant_id=NEW.tenant_id AND a.team_id=NEW.team_id AND a.role=NEW.role
      AND a.status='active' AND (TG_OP='INSERT' OR a.id<>NEW.id)
      AND daterange(a.starts_on, COALESCE(a.ends_on + 1, 'infinity'::date), '[)')
          && daterange(NEW.starts_on, COALESCE(NEW.ends_on + 1, 'infinity'::date), '[)')
  ) THEN
    RAISE EXCEPTION 'overlapping lead responsibility for this team' USING ERRCODE='23P01';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_sports_team_assignment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sports_team_assignment_guard BEFORE INSERT OR UPDATE ON public.sports_team_assignments
FOR EACH ROW EXECUTE FUNCTION public.guard_sports_team_assignment();

CREATE OR REPLACE FUNCTION public.audit_sports_team_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  INSERT INTO public.sports_team_assignment_audit(tenant_id,assignment_id,action,before_data,after_data,actor_id)
  VALUES(NEW.tenant_id,NEW.id,
    CASE WHEN TG_OP='INSERT' THEN 'assigned' WHEN NEW.status='cancelled' THEN 'cancelled' ELSE 'ended' END,
    CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW),(SELECT auth.uid()));
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.audit_sports_team_assignment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sports_team_assignment_audit AFTER INSERT OR UPDATE ON public.sports_team_assignments
FOR EACH ROW EXECUTE FUNCTION public.audit_sports_team_assignment();

COMMIT;
