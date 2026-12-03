import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261203150000_sports_coach_staff_scoped_read_access.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/sports/coach-workspace/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/coach-workspace/page.tsx", import.meta.url), "utf8");

test("coach and staff read policies are tenant- and account-link scoped", () => {
  assert.match(migration, /sports_member_accounts/);
  assert.match(migration, /m\.role IN \('coach','staff'\)/);
  assert.match(migration, /ta\.status='active'/);
  assert.match(migration, /ta\.starts_on<=current_date/);
  assert.match(migration, /cp\.professional_status='active'/);
  assert.match(migration, /sports_training_sessions_assigned_coach_read/);
  assert.match(migration, /sports_training_attendance_assigned_coach_read/);
});

test("workspace API only returns linked user's active assignments and assigned sessions", () => {
  assert.match(api, /resolveTenant/);
  assert.match(api, /\["coach", "staff"\]/);
  assert.match(api, /sports_member_accounts/);
  assert.match(api, /eq\("user_id", context\.user\.id\)/);
  assert.match(api, /eq\("member_id", link\.member_id\)/);
  assert.match(api, /eq\("coach_member_id", link\.member_id\)/);
  assert.match(api, /canEditAttendance: false/);
});

test("coach workspace is read-only and explains current permission limits", () => {
  assert.match(page, /\/api\/sports\/coach-workspace/);
  assert.match(page, /مسئولیت‌های فعال/);
  assert.match(page, /جلسات تمرین تخصیص‌یافته/);
});
