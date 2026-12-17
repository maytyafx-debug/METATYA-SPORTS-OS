import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync(new URL("../app/api/sports/reports/roster/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/reports/page.tsx", import.meta.url), "utf8");

test("named reports use the five canonical tenant-scoped registries", () => {
  for (const table of ["sports_athlete_profiles", "sports_coach_profiles", "sports_referee_profiles", "sports_board_membership_terms", "sports_honors"]) {
    assert.ok(route.includes(`.from("${table}")`), `missing canonical source: ${table}`);
  }
  assert.ok((route.match(/\.eq\("tenant_id", context\.tenantId\)/g) ?? []).length >= 5);
  for (const kind of ["athletes", "coaches", "referees", "board", "champions"]) assert.ok(route.includes(`"${kind}"`));
});

test("champions report selects only columns present in the canonical honors schema", () => {
  assert.match(route, /\.select\("id,recipient_display,title,honor_type,sport_type,achievement_year,achievement_level,competition_name,consent_status,is_public"\)/);
  assert.doesNotMatch(route, /subject_name|medal_type/);
});

test("named reports are manager-only and exclude contact and birth-date fields", () => {
  assert.match(route, /context\.role !== "owner" && context\.role !== "admin"/);
  assert.doesNotMatch(route, /sports_members\([^)]*(phone|birth_date)/);
  assert.doesNotMatch(route, /select\([^)]*(phone|birth_date)/);
  assert.match(route, /Cache-Control/);
});

test("named report filters and CSV export are exposed in the management UI", () => {
  assert.match(page, /NAMED REGISTRY REPORTS/);
  assert.match(page, /sports\/reports\/roster/);
  assert.match(page, /خروجی CSV/);
  assert.match(page, /namedKind/);
  assert.match(page, /namedSport/);
});
