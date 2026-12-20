import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const membersRoute = readFileSync(new URL("app/api/sports/members/route.ts", root), "utf8");
const resultsRoute = readFileSync(new URL("app/api/sports/results/route.ts", root), "utf8");
const dashboard = readFileSync(new URL("app/admin/page.tsx", root), "utf8");
const reviewMigration = readFileSync(new URL("supabase/migrations/20261217180000_sports_results_review_and_retention.sql", root), "utf8");

test("member directory query stays within authenticated column grants", () => {
  assert.match(membersRoute, /select\("id,full_name,sport_type,membership_number,category,status"\)/);
  assert.doesNotMatch(membersRoute, /select\([^\n]*created_at/);
  assert.doesNotMatch(membersRoute, /order\("created_at"/);
  assert.doesNotMatch(membersRoute, /select\([^\n]*(phone|birth_date)/);
});

test("historical individual results are tenant-validated and inserted as unpublished drafts", () => {
  assert.match(resultsRoute, /isTeamResult/);
  assert.match(resultsRoute, /team_id: isTeamResult \? input\.team_id : null/);
  assert.match(resultsRoute, /medalForRank/);
  assert.match(resultsRoute, /sports_members"\)\.select\("id"\)[\s\S]*?\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(resultsRoute, /sports_events"\)\.select\("id,event_date,sport_catalogue_id"\)[\s\S]*?\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(resultsRoute, /Date\.parse\(event\.event_date\) > Date\.now\(\)/);
  assert.match(resultsRoute, /is_public: false, published_at: null, published_by: null/);
  assert.match(resultsRoute, /ثبت اولیه نتیجه؛ پیش‌نویس برای بررسی/);
});

test("results require approval before publication and every decision carries an audit reason", () => {
  assert.match(reviewMigration, /approval_status text NOT NULL DEFAULT 'pending'/);
  assert.match(reviewMigration, /CHECK \(is_public = false OR approval_status = 'approved'\)/);
  assert.match(reviewMigration, /GRANT UPDATE \(approval_status, reviewed_at, reviewed_by, review_reason\)/);
  assert.match(resultsRoute, /action === "approve"/);
  assert.match(resultsRoute, /action === "reject"/);
  assert.match(resultsRoute, /current\.approval_status !== "approved"/);
  assert.match(resultsRoute, /action === "publish"/);
  assert.match(resultsRoute, /action === "unpublish"/);
  assert.match(resultsRoute, /status: "voided", voided_at:/);
  assert.match(resultsRoute, /change_reason: reason/);
  assert.match(resultsRoute, /reviewed_by: context\.user\.id/);
  assert.match(resultsRoute, /approval_status: "pending", reviewed_at: null/);
  assert.match(dashboard, /changeResultWorkflow/);
  assert.match(dashboard, /انتشار عمومی/);
  assert.match(dashboard, /لغو انتشار/);
  assert.doesNotMatch(resultsRoute, /\.delete\(/);
});

test("historical results cannot be cascade-deleted with a member or event", () => {
  assert.match(reviewMigration, /sports_results_event_id_tenant_id_fkey[\s\S]*?ON DELETE RESTRICT/);
  assert.match(reviewMigration, /sports_results_member_id_tenant_id_fkey[\s\S]*?ON DELETE RESTRICT/);
});

test("dashboard keeps successful data sources visible when another endpoint fails", () => {
  assert.match(dashboard, /Promise\.allSettled/);
  assert.match(dashboard, /resultRequest\.status === "fulfilled"/);
  assert.match(dashboard, /pastEvents = events\.filter/);
  assert.match(dashboard, /pastEvents\.map/);
  assert.match(dashboard, /results\.length\.toLocaleString/);
});
