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
const registrationForm = readFileSync("app/portal/registration-form.tsx", "utf8");
const publicInquiryApi = readFileSync("app/api/public/sports-inquiries/route.ts", "utf8");
const publicInquiryManagerApi = readFileSync("app/api/sports/public-inquiries/route.ts", "utf8");
const catalogueTransferMigration = readFileSync(
  "supabase/migrations/20261217101500_sports_member_catalogue_transfer.sql",
  "utf8",
);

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
  assert.match(inquiryPage, /item\.created_member_status === "inactive"/);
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

test("the fixed Ilam shooting application resolves its sport from the canonical public catalogue", () => {
  assert.match(registrationForm, /fetch\("\/api\/public\/sports-catalogue"/);
  assert.match(registrationForm, /item\.name_fa\.trim\(\) === fixedSportType\.trim\(\)/);
  assert.match(registrationForm, /sportCatalogueId: fixedSport\.id/);
  assert.match(registrationForm, /fixedSportType && !form\.sportCatalogueId/);
  assert.match(publicInquiryApi, /p_sport_catalogue_id:\s*sportCatalogueId/);
  assert.match(catalogueTransferMigration, /'shooting', 'تیراندازی', 'Shooting', 'sport'/);
});

test("the canonical sport reference survives inquiry review and is returned with the member record", () => {
  assert.match(publicInquiryManagerApi, /sport_type,sport_catalogue_id,city/);
  assert.match(catalogueTransferMigration, /sport_catalogue_id\s*\) VALUES \([\s\S]*?v_inquiry\.sport_catalogue_id/);
  assert.match(catalogueTransferMigration, /GRANT INSERT \(tenant_id, full_name, sport_type, status, sport_catalogue_id\)/);
  assert.match(memberApi, /sport_type,sport_catalogue_id,membership_number/);
});
