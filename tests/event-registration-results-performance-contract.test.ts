import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const events = read("../app/api/sports/events/route.ts");
const registrations = read("../app/api/sports/competition-registrations/route.ts");
const results = read("../app/api/sports/results/route.ts");
const members = read("../app/api/sports/members/route.ts");

test("partial event edits merge stored values before validation and update", () => {
  assert.match(events, /\.select\("title,sport_type,sport_catalogue_id,event_date,location,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions,is_public"\)/);
  assert.match(events, /mergedInput:Record<string,unknown>=\{\.\.\.existing,\.\.\.input\}/);
  assert.match(events, /const catalogueId=Object\.prototype\.hasOwnProperty\.call\(input,"sport_catalogue_id"\)/);
});

test("event and competition registration reads are bounded", () => {
  assert.match(events, /\.order\("event_date"\)\.limit\(100\)/);
  assert.match(registrations, /\.order\("created_at",\{ascending:false\}\)\.limit\(100\)/);
  assert.match(registrations, /\.order\("event_date"\)\.limit\(100\)/);
});

test("results reads are bounded and image signing concurrency is capped", () => {
  assert.match(results, /\.order\("created_at", \{ ascending: false \}\)\.limit\(100\)/);
  assert.match(results, /mapWithConcurrency\(imagePaths, 6/);
});

test("member directory initial payload is bounded", () => {
  assert.match(members, /\.order\("full_name", \{ ascending: true \}\)\s*\.limit\(200\)/);
});
