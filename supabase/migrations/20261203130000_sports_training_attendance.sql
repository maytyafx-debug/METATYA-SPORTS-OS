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
GRANT SELECT, INSERT, UPDATE ON public.sports_training_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_training_attendance TO authenticated;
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
  IF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    IF v_entity_type = 'session' THEN
      NEW.updated_at := now();
      v_after := to_jsonb(NEW);
    END IF;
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

COMMIT;
