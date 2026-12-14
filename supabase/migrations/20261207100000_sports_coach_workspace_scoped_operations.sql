-- Scoped coach operations: team roster, team-linked sessions and attendance.
-- Additive only. Does not touch existing athlete records or live data.
BEGIN;

ALTER TABLE public.sports_training_sessions
  ADD COLUMN IF NOT EXISTS team_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sports_training_sessions_team_tenant_fk'
      AND conrelid = 'public.sports_training_sessions'::regclass
  ) THEN
    ALTER TABLE public.sports_training_sessions
      ADD CONSTRAINT sports_training_sessions_team_tenant_fk
      FOREIGN KEY (team_id, tenant_id)
      REFERENCES public.sports_teams(id, tenant_id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS sports_training_sessions_team_idx
  ON public.sports_training_sessions(tenant_id, team_id, starts_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  team_id uuid NOT NULL,
  member_id uuid NOT NULL,
  starts_on date NOT NULL DEFAULT current_date,
  ends_on date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','cancelled')),
  notes text CHECK (notes IS NULL OR length(notes) <= 500),
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_team_members_date_check CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT sports_team_members_team_fk FOREIGN KEY (team_id, tenant_id)
    REFERENCES public.sports_teams(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_team_members_member_fk FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_team_members_once UNIQUE (tenant_id, team_id, member_id, starts_on)
);

CREATE INDEX IF NOT EXISTS sports_team_members_roster_idx
  ON public.sports_team_members(tenant_id, team_id, status, starts_on, ends_on);
CREATE INDEX IF NOT EXISTS sports_team_members_member_idx
  ON public.sports_team_members(tenant_id, member_id, status);

CREATE OR REPLACE FUNCTION public.guard_sports_team_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $team_member_guard$
BEGIN
  IF TG_OP='UPDATE' AND (
    NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.team_id IS DISTINCT FROM OLD.team_id OR NEW.member_id IS DISTINCT FROM OLD.member_id
    OR NEW.starts_on IS DISTINCT FROM OLD.starts_on OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
  ) THEN
    RAISE EXCEPTION 'team roster identity is immutable; close and create a new membership' USING ERRCODE='23514';
  END IF;
  IF NEW.status='active' AND EXISTS (
    SELECT 1 FROM public.sports_team_members tm
    WHERE tm.tenant_id=NEW.tenant_id AND tm.team_id=NEW.team_id AND tm.member_id=NEW.member_id
      AND tm.status='active' AND (TG_OP='INSERT' OR tm.id<>NEW.id)
      AND daterange(tm.starts_on, COALESCE(tm.ends_on + 1, 'infinity'::date), '[)')
          && daterange(NEW.starts_on, COALESCE(NEW.ends_on + 1, 'infinity'::date), '[)')
  ) THEN
    RAISE EXCEPTION 'overlapping active team roster membership' USING ERRCODE='23P01';
  END IF;
  NEW.updated_at:=now();
  RETURN NEW;
END;
$team_member_guard$;
REVOKE ALL ON FUNCTION public.guard_sports_team_member() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sports_team_members_guard ON public.sports_team_members;
CREATE TRIGGER sports_team_members_guard
BEFORE INSERT OR UPDATE ON public.sports_team_members
FOR EACH ROW EXECUTE FUNCTION public.guard_sports_team_member();


ALTER TABLE public.sports_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_team_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_team_members_manager_read ON public.sports_team_members;
CREATE POLICY sports_team_members_manager_read ON public.sports_team_members
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id=sports_team_members.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_team_members_manager_insert ON public.sports_team_members;
CREATE POLICY sports_team_members_manager_insert ON public.sports_team_members
FOR INSERT TO authenticated WITH CHECK (
  assigned_by=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=sports_team_members.tenant_id AND m.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role IN ('owner','admin')
  )
);

DROP POLICY IF EXISTS sports_team_members_manager_update ON public.sports_team_members;
CREATE POLICY sports_team_members_manager_update ON public.sports_team_members
FOR UPDATE TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id=sports_team_members.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role IN ('owner','admin')
)) WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id=sports_team_members.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role IN ('owner','admin')
));

DROP POLICY IF EXISTS sports_team_members_assigned_coach_read ON public.sports_team_members;
CREATE POLICY sports_team_members_assigned_coach_read ON public.sports_team_members
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1
  FROM public.sports_member_accounts a
  JOIN public.sports_tenant_memberships m
    ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  JOIN public.sports_coach_profiles cp
    ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
  JOIN public.sports_team_assignments ta
    ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
  WHERE a.tenant_id=sports_team_members.tenant_id
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role='coach'
    AND cp.professional_status='active'
    AND ta.team_id=sports_team_members.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
    AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
));

REVOKE ALL ON public.sports_team_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_team_members TO authenticated;
-- RLS limits writes to owners/admins; coaches receive SELECT only through their assigned teams.


-- Coaches may verify only their own professional profile in scoped RLS checks.
DROP POLICY IF EXISTS sports_coach_profiles_self_read ON public.sports_coach_profiles;
CREATE POLICY sports_coach_profiles_self_read ON public.sports_coach_profiles
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_member_accounts a
  JOIN public.sports_tenant_memberships m
    ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  WHERE a.tenant_id=sports_coach_profiles.tenant_id
    AND a.member_id=sports_coach_profiles.member_id
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role='coach'
));

DROP POLICY IF EXISTS sports_training_sessions_assigned_coach_read ON public.sports_training_sessions;
CREATE POLICY sports_training_sessions_assigned_coach_read ON public.sports_training_sessions
FOR SELECT TO authenticated USING (
  team_id IS NOT NULL AND coach_member_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships m
      ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp
      ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    JOIN public.sports_team_assignments ta
      ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
    WHERE a.tenant_id=sports_training_sessions.tenant_id
      AND a.member_id=sports_training_sessions.coach_member_id
      AND a.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role='coach'
      AND cp.professional_status='active'
      AND ta.team_id=sports_training_sessions.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
      AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
  )
);

DROP POLICY IF EXISTS sports_training_sessions_assigned_coach_insert ON public.sports_training_sessions;
CREATE POLICY sports_training_sessions_assigned_coach_insert ON public.sports_training_sessions
FOR INSERT TO authenticated WITH CHECK (
  created_by=(SELECT auth.uid()) AND status='planned'
  AND team_id IS NOT NULL AND coach_member_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.sports_teams t WHERE t.id=sports_training_sessions.team_id AND t.tenant_id=sports_training_sessions.tenant_id AND t.status='active' AND t.sport_catalogue_id=sports_training_sessions.sport_catalogue_id)
  AND EXISTS (
    SELECT 1
    FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships m
      ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp
      ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    JOIN public.sports_team_assignments ta
      ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
    WHERE a.tenant_id=sports_training_sessions.tenant_id
      AND a.member_id=sports_training_sessions.coach_member_id
      AND a.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role='coach'
      AND cp.professional_status='active'
      AND ta.team_id=sports_training_sessions.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
      AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
  )
);

DROP POLICY IF EXISTS sports_training_attendance_assigned_coach_read ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_assigned_coach_read ON public.sports_training_attendance
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_training_sessions s
  JOIN public.sports_member_accounts a ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
  JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  JOIN public.sports_coach_profiles cp ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
  JOIN public.sports_team_assignments ta ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
  WHERE s.id=sports_training_attendance.session_id
    AND s.tenant_id=sports_training_attendance.tenant_id
    AND s.team_id IS NOT NULL
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role='coach' AND cp.professional_status='active'
    AND ta.team_id=s.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
    AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
    AND EXISTS (
      SELECT 1 FROM public.sports_team_members tm
      WHERE tm.tenant_id=s.tenant_id AND tm.team_id=s.team_id
        AND tm.member_id=sports_training_attendance.member_id
        AND tm.status='active' AND tm.starts_on<=current_date
        AND (tm.ends_on IS NULL OR tm.ends_on>=current_date)
    )
));

DROP POLICY IF EXISTS sports_training_attendance_assigned_coach_insert ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_assigned_coach_insert ON public.sports_training_attendance
FOR INSERT TO authenticated WITH CHECK (
  marked_by=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_training_sessions s
    JOIN public.sports_member_accounts a ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
    JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    JOIN public.sports_team_assignments ta ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
    JOIN public.sports_team_members tm ON tm.tenant_id=s.tenant_id AND tm.team_id=s.team_id
    WHERE s.id=sports_training_attendance.session_id
      AND s.tenant_id=sports_training_attendance.tenant_id
      AND s.team_id IS NOT NULL AND s.status='planned'
      AND a.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role='coach' AND cp.professional_status='active'
      AND ta.team_id=s.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
      AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
      AND tm.member_id=sports_training_attendance.member_id
      AND tm.status='active' AND tm.starts_on<=current_date
      AND (tm.ends_on IS NULL OR tm.ends_on>=current_date)
  )
);

DROP POLICY IF EXISTS sports_training_attendance_assigned_coach_update ON public.sports_training_attendance;
CREATE POLICY sports_training_attendance_assigned_coach_update ON public.sports_training_attendance
FOR UPDATE TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_training_sessions s
  JOIN public.sports_member_accounts a ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
  JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  JOIN public.sports_coach_profiles cp ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
  JOIN public.sports_team_assignments ta ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
  JOIN public.sports_team_members tm ON tm.tenant_id=s.tenant_id AND tm.team_id=s.team_id
  WHERE s.id=sports_training_attendance.session_id AND s.tenant_id=sports_training_attendance.tenant_id
    AND s.team_id IS NOT NULL AND s.status='planned'
    AND a.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role='coach'
    AND cp.professional_status='active' AND ta.team_id=s.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
    AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
    AND tm.member_id=sports_training_attendance.member_id AND tm.status='active'
    AND tm.starts_on<=current_date AND (tm.ends_on IS NULL OR tm.ends_on>=current_date)
)) WITH CHECK (
  marked_by=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sports_training_sessions s
    JOIN public.sports_member_accounts a ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
    JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    JOIN public.sports_team_assignments ta ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
    JOIN public.sports_team_members tm ON tm.tenant_id=s.tenant_id AND tm.team_id=s.team_id
    WHERE s.id=sports_training_attendance.session_id AND s.tenant_id=sports_training_attendance.tenant_id
      AND s.team_id IS NOT NULL AND s.status='planned'
      AND a.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role='coach'
      AND cp.professional_status='active' AND ta.team_id=s.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
      AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
      AND tm.member_id=sports_training_attendance.member_id AND tm.status='active'
      AND tm.starts_on<=current_date AND (tm.ends_on IS NULL OR tm.ends_on>=current_date)
  )
);

CREATE OR REPLACE FUNCTION public.enforce_sports_training_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $attendance_guard$
DECLARE
  v_session_status text;
  v_team_id uuid;
  v_capacity integer;
  v_count bigint;
  v_existing boolean;
  v_actor uuid := (SELECT auth.uid());
  v_is_manager boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authenticated actor required' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id=NEW.tenant_id AND m.user_id=v_actor
      AND m.status='active' AND m.role IN ('owner','admin')
  ) INTO v_is_manager;

  IF TG_OP='UPDATE' AND (
    NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.session_id IS DISTINCT FROM OLD.session_id
    OR NEW.member_id IS DISTINCT FROM OLD.member_id OR NEW.id IS DISTINCT FROM OLD.id
  ) THEN
    RAISE EXCEPTION 'attendance identity is immutable' USING ERRCODE='23514';
  END IF;

  SELECT status, team_id, capacity INTO v_session_status, v_team_id, v_capacity
  FROM public.sports_training_sessions
  WHERE id=NEW.session_id AND tenant_id=NEW.tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'training session not found' USING ERRCODE='P0002';
  END IF;
  IF v_session_status <> 'planned' THEN
    RAISE EXCEPTION 'attendance is locked after session finalization' USING ERRCODE='23514';
  END IF;

  IF NOT v_is_manager AND NOT EXISTS (
    SELECT 1
    FROM public.sports_training_sessions s
    JOIN public.sports_member_accounts a ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
    JOIN public.sports_tenant_memberships m ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    JOIN public.sports_team_assignments ta ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
    JOIN public.sports_team_members tm ON tm.tenant_id=s.tenant_id AND tm.team_id=s.team_id
    WHERE s.id=NEW.session_id AND s.tenant_id=NEW.tenant_id AND s.team_id IS NOT NULL
      AND a.user_id=v_actor AND m.status='active' AND m.role='coach'
      AND cp.professional_status='active' AND ta.team_id=s.team_id AND ta.role IN ('head_coach','assistant_coach') AND ta.status='active'
      AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
      AND tm.member_id=NEW.member_id AND tm.status='active'
      AND tm.starts_on<=current_date AND (tm.ends_on IS NULL OR tm.ends_on>=current_date)
  ) THEN
    RAISE EXCEPTION 'coach must be actively assigned to the session team and athlete' USING ERRCODE='42501';
  END IF;

  IF TG_OP='INSERT' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sports_training_attendance a
      WHERE a.session_id=NEW.session_id AND a.member_id=NEW.member_id
    ) INTO v_existing;
    IF NOT v_existing AND v_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_count FROM public.sports_training_attendance a
      WHERE a.session_id=NEW.session_id AND a.tenant_id=NEW.tenant_id;
      IF v_count>=v_capacity THEN
        RAISE EXCEPTION 'training session capacity reached' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;

  NEW.marked_by:=v_actor;
  NEW.marked_at:=now();
  RETURN NEW;
END;
$attendance_guard$;
REVOKE ALL ON FUNCTION public.enforce_sports_training_attendance() FROM PUBLIC, anon, authenticated;

COMMIT;
