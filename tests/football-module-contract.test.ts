import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import testCase from "node:test";

const page = readFileSync(new URL("../app/football/dashboard/page.tsx", import.meta.url), "utf8");

testCase("football dashboard resolves and persists the canonical football sport reference", () => {
  assert.match(page, /apiFetch\("\/api\/sports\/catalogue"\)/);
  assert.match(page, /item\.code === "football"/);
  assert.match(page, /sport_catalogue_id: footballSportId \|\| null/);
  assert.match(page, /member\.sport_catalogue_id === footballSportId/);
  assert.match(page, /event\.sport_catalogue_id === footballSportId/);
});

testCase("football dashboard preserves legacy football records and reuses shared operations", () => {
  assert.match(page, /!member\.sport_catalogue_id && member\.sport_type === "فوتبال"/);
  assert.match(page, /!event\.sport_catalogue_id && event\.sport_type === "فوتبال"/);
  assert.match(page, /href="\/admin\/competitions"/);
  assert.match(page, /href="\/team-assignments"/);
});

testCase("football write controls are limited to organization owners and admins", () => {
  assert.match(page, /\["owner", "admin"\]\.includes\(role\)/);
});
