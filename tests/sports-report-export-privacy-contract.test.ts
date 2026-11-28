import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const route = readFileSync(new URL("../app/api/sports/reports/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/reports/page.tsx", import.meta.url), "utf8");

test("report API requires a resolved tenant and an explicitly permitted management role", () => {
  assert.match(route, /resolveTenant\(request\)/);
  assert.match(route, /new Set\(\["owner", "admin", "staff"\]\)/);
  assert.match(route, /if \(!reportRoles\.has\(context\.role\)\)/);
  assert.match(route, /context\.tenantId/);
});

test("every report source query is constrained to the resolved tenant", () => {
  const queryLines = route.split("\n").filter(line => /from\("sports_/.test(line));
  assert.ok(queryLines.length >= 4, "expected member, event, result, and facility report queries");
  for (const line of queryLines) {
    assert.match(line, /\.eq\("tenant_id", context\.tenantId\)/, line);
  }
  assert.doesNotMatch(route, /createSupabaseAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
});

test("report response contains aggregate counts only and excludes personal/private fields", () => {
  assert.match(route, /select\("id", \{ count: "exact", head: true \}\)/);
  assert.doesNotMatch(route, /phone|birth_date|privateData|sports_member_private|member_name|full_name/i);
  assert.match(route, /totals:/);
  assert.match(route, /bookings_by_status:/);
});

test("JSON and CSV report responses are non-cacheable and CSV columns are fixed constants", () => {
  assert.match(route, /const noStore = \{ "Cache-Control": "private, no-store" \}/);
  assert.match(route, /Content-Type": "text\/csv; charset=utf-8/);
  assert.match(route, /Content-Disposition/);
  assert.match(route, /\["section", "metric", "count"\]/);
  assert.match(route, /Object\.entries\(report\.bookings_by_status\)/);
  assert.doesNotMatch(route, /input\.[a-zA-Z_]+.*\.join\(|\.join\(.*input\./);
});

test("report UI sends selected tenant and date filters to the protected API and downloads CSV from that API", () => {
  assert.match(page, /fetch\("\/api\/sports\/reports\?/);
  assert.match(page, /"x-tenant-id": tenantId/);
  assert.match(page, /cache: "no-store"/);
  assert.match(page, /fetchReport\("csv"\)/);
  assert.match(page, /URL\.createObjectURL\(blob\)/);
  assert.match(page, /setReport\(null\)/);
});
