import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261203150000_sports_coach_staff_scoped_read_access.sql", import.meta.url), "utf8");
const operationsMigration = readFileSync(new URL("../supabase/migrations/20261207100000_sports_coach_workspace_scoped_operations.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/sports/coach-workspace/route.ts", import.meta.url), "utf8");
const attendanceApi = readFileSync(new URL("../app/api/sports/training/attendance/route.ts", import.meta.url), "utf8");
const rosterApi = readFileSync(new URL("../app/api/sports/team-assignments/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/coach-workspace/page.tsx", import.meta.url), "utf8");
const rosterPage = readFileSync(new URL("../app/team-assignments/page.tsx", import.meta.url), "utf8");

test("coach read access remains tenant-, account-, assignment- and qualification-scoped", () => {
  assert.match(migration, /sports_member_accounts/);
  assert.match(migration, /m\.role IN \('coach','staff'\)/);
  assert.match(migration, /ta\.status='active'/);
  assert.match(migration, /ta\.starts_on<=current_date/);
  assert.match(migration, /cp\.professional_status='active'/);
});

test("coach operations require a team roster and active team assignment", () => {
  assert.match(operationsMigration, /CREATE TABLE IF NOT EXISTS public\.sports_team_members/);
  assert.match(operationsMigration, /sports_coach_profiles_self_read/);\n  assert.match(operationsMigration, /sports_training_sessions_assigned_coach_insert/);
  assert.match(operationsMigration, /sports_training_attendance_assigned_coach_insert/);
  assert.match(operationsMigration, /sports_training_attendance_assigned_coach_update/);
  assert.match(operationsMigration, /team_id IS NOT NULL/);
  assert.match(operationsMigration, /tm\.member_id=NEW\.member_id/);
  assert.match(operationsMigration, /cp\.professional_status='active'/);
  assert.match(operationsMigration, /ta\.team_id=s\.team_id/);
  assert.match(operationsMigration, /attendance is locked after session finalization/);
});

test("workspace API only exposes assigned teams, their roster and linked coach sessions", () => {
  assert.match(api, /resolveTenant/);
  assert.match(api, /sports_member_accounts/);
  assert.match(api, /eq\("user_id", context\.user\.id\)/);
  assert.match(api, /sports_team_members/);
  assert.match(api, /eq\("coach_member_id", link\.member_id\)/);
  assert.match(api, /canCreateSessions: activeCoach/);
  assert.match(api, /canEditAttendance: activeCoach/);
  assert.match(api, /export async function POST/);
  assert.match(api, /برای این تیم مسئولیت فعال مربی ندارید/);
});

test("attendance API validates coach ownership and active team roster before upsert", () => {
  assert.match(attendanceApi, /context\.role !== "coach"/);
  assert.match(attendanceApi, /resolveCoachSession/);
  assert.match(attendanceApi, /sports_team_members/);
  assert.match(attendanceApi, /فقط ورزشکاران فعال تیم تخصیص‌یافته قابل ثبت هستند/);
  assert.match(attendanceApi, /upsert\(normalized/);
});

test("managers can maintain team roster while coach UI provides real session and attendance controls", () => {
  assert.match(rosterApi, /add_team_member/);
  assert.match(rosterApi, /sports_team_members/);
  assert.match(rosterPage, /فهرست ورزشکاران تیم/);
  assert.match(page, /ثبت جلسه تمرین/);
  assert.match(page, /ثبت حضور و غیاب/);
  assert.match(page, /saveAttendance/);
});
