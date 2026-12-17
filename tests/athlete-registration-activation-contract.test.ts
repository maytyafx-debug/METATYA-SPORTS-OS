import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const inquiryPage = readFileSync("app/inquiries/page.tsx", "utf8");
const memberApi = readFileSync("app/api/sports/members/route.ts", "utf8");
const inquiryReviewMigration = readFileSync(
  "supabase/migrations/20261125093551_sports_inquiry_membership_review.sql",
  "utf8",
);
const provisionApi = readFileSync("app/api/sports/member-accounts/provision/route.ts", "utf8");

test("approved public inquiries create an inactive member file pending controlled activation", () => {
  assert.match(inquiryReviewMigration, /p_status\s*=\s*'approved'[\s\S]*?INSERT INTO public\.sports_members/);
  assert.match(inquiryReviewMigration, /v_inquiry\.sport_type,\s*'inactive'/);
  assert.match(memberApi, /if \("status" in input\)/);
  assert.match(memberApi, /\["active", "inactive", "suspended"\]/);
});

test("the inquiry review workspace reads tenant-scoped member status before offering activation", () => {
  assert.match(inquiryPage, /fetch\("\/api\/sports\/members"/);
  assert.match(inquiryPage, /created_member_status/);
  assert.match(inquiryPage, /\.map\(\(inquiry\) => \(\{/);
});

test("only an approved inquiry with an inactive linked file can activate through the tenant-scoped member API", () => {
  assert.match(inquiryPage, /inquiry\.status !== "approved"/);
  assert.match(inquiryPage, /inquiry\.created_member_status === "inactive"/);
  assert.match(inquiryPage, /method: "PATCH"/);
  assert.match(inquiryPage, /"x-tenant-id": tenantId/);
  assert.match(inquiryPage, /JSON\.stringify\(\{ id: inquiry\.created_member_id, status: "active" \}\)/);
  assert.match(memberApi, /resolveTenant\(req\)/);
  assert.match(memberApi, /canUpdateMember\(context\.role\)/);
  assert.match(memberApi, /\.eq\("tenant_id", context\.tenantId\)/);
});

test("active approved files continue to the existing invitation and account-link workflow", () => {
  assert.match(inquiryPage, /item\.created_member_status === "active"/);
  assert.match(inquiryPage, /href="\/member-access"/);
  assert.match(provisionApi, /member\.status !== "active"/);
  assert.match(provisionApi, /sports_member_accounts/);
});
