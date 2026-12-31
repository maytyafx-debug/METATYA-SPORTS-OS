import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync(new URL("../app/api/sports/public-inquiries/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/inquiries/page.tsx", import.meta.url), "utf8");

test("public inquiry review queue reads only unresolved requests, never the athlete directory", () => {
  assert.match(route, /\.in\("status", \["pending", "under_review", "needs_info"\]\)/);\n  assert.match(route, /\.eq\("status", "approved"\)/);\n  assert.match(route, /Promise\.all\(\[/);
  assert.doesNotMatch(route, /from\("sports_members"\)[\s\S]*?\.select\([^)]*full_name/);
});

test("approved inquiries leave the review queue after membership activation", () => {
  assert.match(route, /row\.status !== "approved" \|\| !row\.created_member_id/);
  assert.match(route, /!memberStates\.get\(row\.created_member_id\)\?\.membership_activated_at/);
});

test("review page labels the list as open requests, not all members", () => {
  assert.match(page, /درخواست‌های نیازمند بررسی/);
  assert.match(page, /پرونده ورزشکاران فعال در این صف نمایش داده نمی‌شود/);
});
