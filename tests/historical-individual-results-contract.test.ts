import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const membersRoute = readFileSync(new URL("app/api/sports/members/route.ts", root), "utf8");
const resultsRoute = readFileSync(new URL("app/api/sports/results/route.ts", root), "utf8");
const dashboard = readFileSync(new URL("app/admin/page.tsx", root), "utf8");

test("member directory query stays within authenticated column grants", () => {
  assert.match(membersRoute, /select\("id,full_name,sport_type,membership_number,category,status"\)/);
  assert.doesNotMatch(membersRoute, /select\([^\n]*created_at/);
  assert.doesNotMatch(membersRoute, /order\("created_at"/);
  assert.doesNotMatch(membersRoute, /select\([^\n]*(phone|birth_date)/);
});

test("historical individual results are tenant-validated and always inserted unpublished", () => {
  assert.match(resultsRoute, /"team_id" in input/);
  assert.match(resultsRoute, /sports_members"\)\.select\("id"\)[\s\S]*?\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(resultsRoute, /sports_events"\)\.select\("id,event_date"\)[\s\S]*?\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(resultsRoute, /Date\.parse\(event\.event_date\) > Date\.now\(\)/);
  assert.match(resultsRoute, /is_public: false, published_at: null, published_by: null/);
});

test("result publication lifecycle is disabled during historical draft entry", () => {
  assert.match(resultsRoute, /گردش انتشار و ابطال در مرحله ثبت نتایج تاریخی غیرفعال است/);
  assert.match(resultsRoute, /if \(current\.is_public\)[\s\S]*?فقط پس از بازبینی/);
  assert.match(dashboard, /پیش‌نویس داخلی/);
  assert.doesNotMatch(dashboard, /changeResultLifecycle/);
});

test("dashboard keeps successful data sources visible when another endpoint fails", () => {
  assert.match(dashboard, /Promise\.allSettled/);
  assert.match(dashboard, /resultRequest\.status === "fulfilled"/);
  assert.match(dashboard, /pastEvents = events\.filter/);
  assert.match(dashboard, /pastEvents\.map/);
  assert.match(dashboard, /results\.length\.toLocaleString/);
});
