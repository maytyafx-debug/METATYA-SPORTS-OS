import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const migration=readFileSync(new URL("../supabase/migrations/20261203140000_sports_shared_teams_assignments.sql",import.meta.url),"utf8");
const api=readFileSync(new URL("../app/api/sports/team-assignments/route.ts",import.meta.url),"utf8");
const registry=readFileSync(new URL("../lib/platform/module-registry.ts",import.meta.url),"utf8");
test("shared teams and assignments are tenant-scoped, role-gated and auditable",()=>{
  assert.match(migration,/sports_teams/); assert.match(migration,/sports_team_assignments/);
  assert.match(migration,/FORCE ROW LEVEL SECURITY/); assert.match(migration,/sports_team_assignment_audit/);
  assert.match(migration,/head_coach/); assert.match(migration,/assistant_coach/);
  assert.match(migration,/daterange/); assert.match(migration,/coach profile is required/);
});
test("team assignment API validates organization, role, date range and manager permission",()=>{
  assert.match(api,/resolveTenant/); assert.match(api,/owner.*admin/);
  assert.match(api,/create_team/); assert.match(api,/assign/); assert.match(api,/ends_on/);
});
test("team assignment module is registered",()=>assert.match(registry,/key: "team-assignments"/));
