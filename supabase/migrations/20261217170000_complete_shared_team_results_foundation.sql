-- Forward-only reconciliation for the shared team foundation and team results.
-- This migration deliberately preserves every existing individual result.
-- It is safe whether the older 20261203140000 migration has already created
-- the shared team tables or those tables are still absent from the live schema.
BEGIN;

-- Reconcile the missing historical team foundation without replaying or
-- editing the old migration file.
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

-- A separate roster-history table is required by the existing team API.
CREATE TABLE IF NOT EXISTS public.sports_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  team_id uuid NOT NULL,
  member_id uuid NOT NULL,
  starts_on date NOT NULL DEFAULT current_date,
  ends_on date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','cancelled')),
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_team_members_date_check CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT sports_team_members_team_fk FOREIGN KEY (team_id, tenant_id)
    REFERENCES public.sports_teams(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_team_members_member_fk FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_team_members_roster_history_idx
  ON public.sports_team_members(tenant_id, team_id, starts_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_team_members_member_history_idx
  ON public.sports_team_members(tenant_id, member_id, starts_on DESC);

CREATE TABLE IF NOT EXISTS public.sports_team_member_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  roster_entry_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('added','ended','cancelled')),
  before_data jsonb,
  after_data jsonb NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_team_member_audit_history_idx
  ON public.sports_team_member_audit(tenant_id, roster_entry_id, created_at DESC);

-- RLS and policies are installed only when absent, so this also works after
-- the older team migration has already run.
ALTER TABLE public.sports_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_teams FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignment_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_assignment_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_members FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_member_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_member_audit FORCE ROW LEVEL SECURITY;

DO $policies$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_teams' AND policyname='sports_teams_manager_read') THEN
    CREATE POLICY sports_teams_manager_read ON public.sports_teams FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_teams.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_teams' AND policyname='sports_teams_manager_insert') THEN
    CREATE POLICY sports_teams_manager_insert ON public.sports_teams FOR INSERT TO authenticated
      WITH CHECK (created_by=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships m
        WHERE m.tenant_id=sports_teams.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_assignments' AND policyname='sports_team_assignments_manager_read') THEN
    CREATE POLICY sports_team_assignments_manager_read ON public.sports_team_assignments FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_assignments' AND policyname='sports_team_assignments_manager_insert') THEN
    CREATE POLICY sports_team_assignments_manager_insert ON public.sports_team_assignments FOR INSERT TO authenticated
      WITH CHECK (assigned_by=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships m
        WHERE m.tenant_id=sports_team_assignments.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_assignments' AND policyname='sports_team_assignments_manager_update') THEN
    CREATE POLICY sports_team_assignments_manager_update ON public.sports_team_assignments FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignments.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_assignment_audit' AND policyname='sports_team_assignment_audit_manager_read') THEN
    CREATE POLICY sports_team_assignment_audit_manager_read ON public.sports_team_assignment_audit FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_assignment_audit.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_members' AND policyname='sports_team_members_manager_read') THEN
    CREATE POLICY sports_team_members_manager_read ON public.sports_team_members FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_members.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_members' AND policyname='sports_team_members_manager_insert') THEN
    CREATE POLICY sports_team_members_manager_insert ON public.sports_team_members FOR INSERT TO authenticated
      WITH CHECK (assigned_by=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sports_tenant_memberships m
        WHERE m.tenant_id=sports_team_members.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_members' AND policyname='sports_team_members_manager_update') THEN
    CREATE POLICY sports_team_members_manager_update ON public.sports_team_members FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_members.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_members.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_team_member_audit' AND policyname='sports_team_member_audit_manager_read') THEN
    CREATE POLICY sports_team_member_audit_manager_read ON public.sports_team_member_audit FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_team_member_audit.tenant_id
        AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin')));
  END IF;
END;
$policies$;

REVOKE ALL ON public.sports_teams, public.sports_team_assignments, public.sports_team_assignment_audit,
  public.sports_team_members, public.sports_team_member_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_teams TO authenticated;
GRANT SELECT, INSERT ON public.sports_team_assignments TO authenticated;
GRANT UPDATE (ends_on,status,notes,updated_at) ON public.sports_team_assignments TO authenticated;
GRANT SELECT ON public.sports_team_assignment_audit TO authenticated;
GRANT SELECT, INSERT ON public.sports_team_members TO authenticated;
GRANT UPDATE (ends_on,status,updated_at) ON public.sports_team_members TO authenticated;
GRANT SELECT ON public.sports_team_member_audit TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_sports_team_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_coach_status text;
BEGIN
  IF TG_OP='UPDATE' AND (
    NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.team_id IS DISTINCT FROM OLD.team_id OR
    NEW.member_id IS DISTINCT FROM OLD.member_id OR NEW.role IS DISTINCT FROM OLD.role OR
    NEW.starts_on IS DISTINCT FROM OLD.starts_on OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
  ) THEN
    RAISE EXCEPTION 'team assignment identity is immutable; close and create a new assignment' USING ERRCODE='23514';
  END IF;
  IF NEW.role IN ('head_coach','assistant_coach') AND NEW.status='active' THEN
    SELECT professional_status INTO v_coach_status FROM public.sports_coach_profiles
      WHERE tenant_id=NEW.tenant_id AND member_id=NEW.member_id;
    IF v_coach_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'an active coach profile is required for coaching assignments' USING ERRCODE='23514';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sports_team_assignments a
    WHERE a.tenant_id=NEW.tenant_id AND a.team_id=NEW.team_id AND a.member_id=NEW.member_id
      AND a.role=NEW.role AND a.status='active' AND (TG_OP='INSERT' OR a.id<>NEW.id)
      AND daterange(a.starts_on, COALESCE(a.ends_on + 1, 'infinity'::date), '[)')
          && daterange(NEW.starts_on, COALESCE(NEW.ends_on + 1, 'infinity'::date), '[)')
  ) THEN RAISE EXCEPTION 'overlapping assignment for the same team member and role' USING ERRCODE='23P01'; END IF;
  IF NEW.role IN ('head_coach','team_manager') AND NEW.status='active' AND EXISTS (
    SELECT 1 FROM public.sports_team_assignments a
    WHERE a.tenant_id=NEW.tenant_id AND a.team_id=NEW.team_id AND a.role=NEW.role
      AND a.status='active' AND (TG_OP='INSERT' OR a.id<>NEW.id)
      AND daterange(a.starts_on, COALESCE(a.ends_on + 1, 'infinity'::date), '[)')
          && daterange(NEW.starts_on, COALESCE(NEW.ends_on + 1, 'infinity'::date), '[)')
  ) THEN RAISE EXCEPTION 'overlapping lead responsibility for this team' USING ERRCODE='23P01'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_sports_team_assignment() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sports_team_assignment_guard ON public.sports_team_assignments;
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
DROP TRIGGER IF EXISTS sports_team_assignment_audit ON public.sports_team_assignments;
CREATE TRIGGER sports_team_assignment_audit AFTER INSERT OR UPDATE ON public.sports_team_assignments
FOR EACH ROW EXECUTE FUNCTION public.audit_sports_team_assignment();

-- Serialize roster changes by locking the team row before checking overlapping
-- active membership intervals. This avoids concurrent duplicate active roster
-- entries for the same member/team.
CREATE OR REPLACE FUNCTION public.guard_sports_team_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_team_status text; v_member_status text;
BEGIN
  IF TG_OP='UPDATE' AND (
    NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.team_id IS DISTINCT FROM OLD.team_id OR
    NEW.member_id IS DISTINCT FROM OLD.member_id OR NEW.starts_on IS DISTINCT FROM OLD.starts_on OR
    NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
  ) THEN
    RAISE EXCEPTION 'team roster identity is immutable; end and create a new roster entry' USING ERRCODE='23514';
  END IF;
  SELECT status INTO v_team_status FROM public.sports_teams
    WHERE id=NEW.team_id AND tenant_id=NEW.tenant_id FOR UPDATE;
  IF NOT FOUND OR v_team_status <> 'active' THEN
    RAISE EXCEPTION 'an active team in the same organization is required' USING ERRCODE='23503';
  END IF;
  SELECT status INTO v_member_status FROM public.sports_members
    WHERE id=NEW.member_id AND tenant_id=NEW.tenant_id;
  IF NOT FOUND OR v_member_status <> 'active' THEN
    RAISE EXCEPTION 'an active member in the same organization is required' USING ERRCODE='23503';
  END IF;
  IF NEW.status='active' AND EXISTS (
    SELECT 1 FROM public.sports_team_members m
    WHERE m.tenant_id=NEW.tenant_id AND m.team_id=NEW.team_id AND m.member_id=NEW.member_id
      AND m.status='active' AND (TG_OP='INSERT' OR m.id<>NEW.id)
      AND daterange(m.starts_on,COALESCE(m.ends_on + 1,'infinity'::date),'[)')
          && daterange(NEW.starts_on,COALESCE(NEW.ends_on + 1,'infinity'::date),'[)')
  ) THEN
    RAISE EXCEPTION 'overlapping active team membership' USING ERRCODE='23P01';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_sports_team_member() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sports_team_member_guard ON public.sports_team_members;
CREATE TRIGGER sports_team_member_guard BEFORE INSERT OR UPDATE ON public.sports_team_members
FOR EACH ROW EXECUTE FUNCTION public.guard_sports_team_member();

CREATE OR REPLACE FUNCTION public.audit_sports_team_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  INSERT INTO public.sports_team_member_audit(tenant_id,roster_entry_id,action,before_data,after_data,actor_id)
  VALUES(NEW.tenant_id,NEW.id,
    CASE WHEN TG_OP='INSERT' THEN 'added' WHEN NEW.status='cancelled' THEN 'cancelled' ELSE 'ended' END,
    CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW),(SELECT auth.uid()));
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.audit_sports_team_member() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sports_team_member_audit ON public.sports_team_members;
CREATE TRIGGER sports_team_member_audit AFTER INSERT OR UPDATE ON public.sports_team_members
FOR EACH ROW EXECUTE FUNCTION public.audit_sports_team_member();

-- Extend the canonical individual-results table. Existing rows remain
-- individual rows (member_id populated, team_id NULL).
ALTER TABLE public.sports_results ALTER COLUMN member_id DROP NOT NULL;
ALTER TABLE public.sports_results ADD COLUMN IF NOT EXISTS team_id uuid;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.sports_results'::regclass AND conname='sports_results_team_tenant_fk') THEN
    ALTER TABLE public.sports_results ADD CONSTRAINT sports_results_team_tenant_fk
      FOREIGN KEY (team_id,tenant_id) REFERENCES public.sports_teams(id,tenant_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.sports_results'::regclass AND conname='sports_results_exactly_one_participant_check') THEN
    ALTER TABLE public.sports_results ADD CONSTRAINT sports_results_exactly_one_participant_check
      CHECK ((member_id IS NOT NULL AND team_id IS NULL) OR (member_id IS NULL AND team_id IS NOT NULL));
  END IF;
END;
$constraints$;
GRANT SELECT (team_id), INSERT (team_id), UPDATE (team_id) ON public.sports_results TO authenticated;
CREATE INDEX IF NOT EXISTS sports_results_team_tenant_event_idx
  ON public.sports_results(tenant_id,team_id,event_id) WHERE team_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_sports_result_team_compatibility()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_team_sport uuid; v_event_sport uuid;
BEGIN
  IF NEW.team_id IS NULL THEN RETURN NEW; END IF;
  SELECT sport_catalogue_id INTO v_team_sport FROM public.sports_teams
    WHERE id=NEW.team_id AND tenant_id=NEW.tenant_id;
  SELECT sport_catalogue_id INTO v_event_sport FROM public.sports_events
    WHERE id=NEW.event_id AND tenant_id=NEW.tenant_id;
  IF v_team_sport IS NULL OR v_event_sport IS NULL OR v_team_sport IS DISTINCT FROM v_event_sport THEN
    RAISE EXCEPTION 'team and event must use the same configured sport catalogue entry' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_sports_result_team_compatibility() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sports_results_team_sport_guard ON public.sports_results;
CREATE TRIGGER sports_results_team_sport_guard BEFORE INSERT OR UPDATE OF team_id,event_id,tenant_id
ON public.sports_results FOR EACH ROW EXECUTE FUNCTION public.guard_sports_result_team_compatibility();

COMMIT;
