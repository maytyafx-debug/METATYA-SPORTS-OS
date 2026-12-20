-- Scoped read access for linked coaches and team staff.
-- No write privilege is granted to coach/staff roles in this phase.
BEGIN;

CREATE POLICY sports_teams_assigned_staff_read ON public.sports_teams
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1
  FROM public.sports_member_accounts a
  JOIN public.sports_tenant_memberships m
    ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  JOIN public.sports_team_assignments ta
    ON ta.tenant_id=a.tenant_id AND ta.member_id=a.member_id
  WHERE a.tenant_id=sports_teams.tenant_id
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role IN ('coach','staff')
    AND ta.team_id=sports_teams.id AND ta.status='active'
    AND ta.starts_on<=current_date AND (ta.ends_on IS NULL OR ta.ends_on>=current_date)
));

CREATE POLICY sports_team_assignments_self_read ON public.sports_team_assignments
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_member_accounts a
  JOIN public.sports_tenant_memberships m
    ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  WHERE a.tenant_id=sports_team_assignments.tenant_id
    AND a.member_id=sports_team_assignments.member_id
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role IN ('coach','staff')
));

CREATE POLICY sports_training_sessions_assigned_coach_read ON public.sports_training_sessions
FOR SELECT TO authenticated
USING (
  coach_member_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    JOIN public.sports_tenant_memberships m
      ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
    JOIN public.sports_coach_profiles cp
      ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
    WHERE a.tenant_id=sports_training_sessions.tenant_id
      AND a.member_id=sports_training_sessions.coach_member_id
      AND a.user_id=(SELECT auth.uid())
      AND m.status='active' AND m.role='coach'
      AND cp.professional_status='active'
  )
);

CREATE POLICY sports_training_attendance_assigned_coach_read ON public.sports_training_attendance
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_training_sessions s
  JOIN public.sports_member_accounts a
    ON a.tenant_id=s.tenant_id AND a.member_id=s.coach_member_id
  JOIN public.sports_tenant_memberships m
    ON m.tenant_id=a.tenant_id AND m.user_id=a.user_id
  JOIN public.sports_coach_profiles cp
    ON cp.tenant_id=a.tenant_id AND cp.member_id=a.member_id
  WHERE s.id=sports_training_attendance.session_id
    AND s.tenant_id=sports_training_attendance.tenant_id
    AND a.user_id=(SELECT auth.uid())
    AND m.status='active' AND m.role='coach'
    AND cp.professional_status='active'
));

COMMIT;
