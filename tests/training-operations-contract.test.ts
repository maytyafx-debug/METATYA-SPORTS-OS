import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(new URL("../supabase/migrations/20261203130000_sports_training_attendance.sql", import.meta.url), "utf8");
const sessions = readFileSync(new URL("../app/api/sports/training/sessions/route.ts", import.meta.url), "utf8");
const attendance = readFileSync(new URL("../app/api/sports/training/attendance/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/training/page.tsx", import.meta.url), "utf8");
const registry = readFileSync(new URL("../lib/platform/module-registry.ts", import.meta.url), "utf8");

test("training sessions and attendance are tenant-scoped and audited", () => {
  assert.match(migration, /sports_training_sessions/);
  assert.match(migration, /sports_training_attendance/);
  assert.match(migration, /sports_training_audit/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /m\.role IN \('owner','admin','staff'\)/);
  assert.match(migration, /sports_training_attendance_member_fk/);\n  assert.match(migration, /enforce_sports_training_attendance/);\n  assert.match(migration, /training session capacity reached/);\n  assert.match(migration, /FOR UPDATE/);
});

test("training APIs validate tenant members, active coaches and attendance statuses", () => {
  assert.match(sessions, /resolveTenant/);
  assert.match(sessions, /sports_coach_profiles/);
  assert.match(sessions, /resolveSportCatalogueSelection/);
  assert.match(attendance, /sports_members/);
  assert.match(attendance, /present.*absent.*late.*excused/);
  assert.match(attendance, /session\.status !== "planned"/);
});

test("training workspace is linked to the module registry and manager navigation", () => {
  assert.match(page, /برنامه تمرین و حضور و غیاب/);
  assert.match(page, /ذخیره حضور و غیاب/);
  assert.match(registry, /key: "training"/);
  assert.match(registry, /routePath: "\/training"/);
});
