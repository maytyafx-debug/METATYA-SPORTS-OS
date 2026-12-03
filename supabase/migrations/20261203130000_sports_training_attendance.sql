-- Shared tenant-scoped training sessions and attendance.
-- Additive only. Existing member, specialist and sport records remain unchanged.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_training_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 180),
  sport_catalogue_id uuid REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT,
  coach_member_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  location text,
  capacity integer CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 10000),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','completed','cancelled')),
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_training_sessions_time_check CHECK (ends_at > starts_at),
  CONSTRAINT sports_training_sessions_tenant_id_unique UNIQUE (id, tenant_id),
  CONSTRAINT sports_training_sessions_coach_fk
    FOREIGN KEY (coach_member_id, tenant_id)
    REFERENCES public.sports_coach_profiles(member_id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS sports_training_sessions_tenant_starts_idx
  ON public.sports_training_sessions(tenant_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS sports_training_sessions_coach_idx
  ON public.sports_training_sessions(tenant_id, coach_member_id, starts_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_training_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL,
  member_id uuid NOT NULL,
  attendance_status text NOT NULL CHECK (attendance_status IN ('present','absent','late','excused')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  marked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_training_attendance_once UNIQUE (session_id, member_id),
  CONSTRAINT sports_training_attendance_session_fk
    FOREIGN KEY (session_id, tenant_id)
    REFERENCES public.sports_training_sessions(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_training_attendance_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS sports_training_attendance_tenant_session_idx
  ON public.sports_training_attendance(tenant_id, session_id, attendance_status);
CREATE INDEX IF NOT EXISTS sports_training_attendance_member_idx
  ON public.sports_training_attendance(tenant_id, member_id, marked_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_training_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  entity_type text NOT NULL CHECK (entity_type IN ('session','attendance')),
  entity_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated')),
  before_data jsonb,
  after_data jsonb NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_training_audit_tenant_history_idx
  ON public.sports_training_audit(tenant_id, created_at DESC);

ALTER TABLE public.sports_training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_training_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_training_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_training_attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_training_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_training_audit FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_training_sessions_member_read ON public.sports_training_sessions;
CREATE POLICY sports_training_sessions_member_read ON public.sports_training_sessions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_sessions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_sessions_manager_insert ON public.sports_training_sessions;
CREATE POLICY sports_training_sessions_manager_insert ON public.sports_training_sessions
  FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_sessions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_sessions_manager_update ON public.sports_training_sessions;
CREATE POLICY sports_training_sessions_manager_update ON public.sports_training_sessions
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_sessions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_sessions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_attendance_member_read ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_member_read ON public.sports_training_attendance
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_attendance.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_attendance_manager_insert ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_manager_insert ON public.sports_training_attendance
  FOR INSERT TO authenticated
  WITH CHECK (marked_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_attendance.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_attendance_manager_update ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_manager_update ON public.sports_training_attendance
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_attendance.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ))
  WITH CHECK (marked_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_training_attendance.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin','staff')
  ));

DROP POLICY IF EXISTS sports_training_audit_service_read ON public.sports_training_audit;
CREATE POLICY sports_training_audit_service_read ON public.sports_training_audit
  FOR SELECT TO service_role USING (true);

REVOKE ALL ON public.sports_training_sessions, public.sports_training_attendance,
  public.sports_training_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_training_sessions TO authenticated;
GRANT UPDATE (status) ON public.sports_training_sessions TO authenticated;
GRANT SELECT, INSERT ON public.sports_training_attendance TO authenticated;
GRANT UPDATE (attendance_status, note, marked_by, marked_at) ON public.sports_training_attendance TO authenticated;
GRANT SELECT ON public.sports_training_audit TO service_role;

CREATE OR REPLACE FUNCTION public.audit_sports_training_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $training_audit$
DECLARE
  v_tenant_id uuid;
  v_entity_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_entity_type text := TG_ARGV[0];
BEGIN
  IF v_entity_type = 'session' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.status <> 'planned' OR NEW.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'training sessions must be created as planned by the authenticated actor' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.created_by IS DISTINCT FROM OLD.created_by
         OR OLD.status <> 'planned' OR NEW.status NOT IN ('completed','cancelled') THEN
        RAISE EXCEPTION 'training session identity is immutable and only planned sessions can be finalized' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    IF v_entity_type = 'session' THEN NEW.updated_at := now(); END IF;
    v_after := to_jsonb(NEW);
    v_tenant_id := NEW.tenant_id;
    v_entity_id := NEW.id;
  ELSE
    v_after := to_jsonb(NEW);
    v_tenant_id := NEW.tenant_id;
    v_entity_id := NEW.id;
  END IF;

  INSERT INTO public.sports_training_audit
    (tenant_id, entity_type, entity_id, action, before_data, after_data, actor_id)
  VALUES (
    v_tenant_id, v_entity_type, v_entity_id,
    CASE WHEN TG_OP = 'INSERT' THEN 'created' ELSE 'updated' END,
    v_before, v_after, (SELECT auth.uid())
  );
  RETURN NEW;
END;
$training_audit$;

DROP TRIGGER IF EXISTS sports_training_sessions_audit ON public.sports_training_sessions;
CREATE TRIGGER sports_training_sessions_audit
  BEFORE INSERT OR UPDATE ON public.sports_training_sessions
  FOR EACH ROW EXECUTE FUNCTION public.audit_sports_training_change('session');

DROP TRIGGER IF EXISTS sports_training_attendance_audit ON public.sports_training_attendance;
CREATE TRIGGER sports_training_attendance_audit
  AFTER INSERT OR UPDATE ON public.sports_training_attendance
  FOR EACH ROW EXECUTE FUNCTION public.audit_sports_training_change('attendance');

REVOKE ALL ON FUNCTION public.audit_sports_training_change() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_sports_training_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $attendance_guard$
DECLARE
  v_session_status text;
  v_capacity integer;
  v_count bigint;
  v_existing boolean;
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = NEW.tenant_id AND m.user_id = v_actor
      AND m.status = 'active' AND m.role IN ('owner','admin','staff')
  ) THEN
    RAISE EXCEPTION 'authorized training staff required' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR
    NEW.session_id IS DISTINCT FROM OLD.session_id OR
    NEW.member_id IS DISTINCT FROM OLD.member_id OR
    NEW.id IS DISTINCT FROM OLD.id
  ) THEN
    RAISE EXCEPTION 'attendance identity is immutable' USING ERRCODE = '23514';
  END IF;

  SELECT status, capacity INTO v_session_status, v_capacity
  FROM public.sports_training_sessions
  WHERE id = NEW.session_id AND tenant_id = NEW.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'training session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_session_status <> 'planned' THEN
    RAISE EXCEPTION 'attendance is locked after session finalization' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sports_training_attendance a
      WHERE a.session_id = NEW.session_id AND a.member_id = NEW.member_id
    ) INTO v_existing;
    IF NOT v_existing AND v_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_count
      FROM public.sports_training_attendance a
      WHERE a.session_id = NEW.session_id AND a.tenant_id = NEW.tenant_id;
      IF v_count >= v_capacity THEN
        RAISE EXCEPTION 'training session capacity reached' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  NEW.marked_by := v_actor;
  NEW.marked_at := now();
  RETURN NEW;
END;
$attendance_guard$;

DROP TRIGGER IF EXISTS sports_training_attendance_guard ON public.sports_training_attendance;
CREATE TRIGGER sports_training_attendance_guard
  BEFORE INSERT OR UPDATE ON public.sports_training_attendance
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sports_training_attendance();
REVOKE ALL ON FUNCTION public.enforce_sports_training_attendance() FROM PUBLIC, anon, authenticated;

COMMIT;
