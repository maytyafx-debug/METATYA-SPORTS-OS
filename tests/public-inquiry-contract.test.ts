import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const reviewMigration = read("../supabase/migrations/20261228090000_public_inquiry_tenant_scoped_review_rpc.sql");
const reviewRoute = read("../app/api/sports/public-inquiries/route.ts");
const publicRoute = read("../app/api/public/sports-inquiries/route.ts");
const catalogueRoute = read("../app/api/public/sports-catalogue/route.ts");
const registrationForm = read("../app/portal/registration-form.tsx");
const inquiryPage = read("../app/inquiries/page.tsx");
const intakeMigration = read("../supabase/migrations/20261123143000_public_sports_inquiries.sql");

test("tenant-scoped inquiry review RPC is reproducible and manager-authorized", () => {
  assert.match(reviewMigration, /review_sports_public_inquiry\s*\(\s*p_inquiry_id uuid,\s*p_tenant_id uuid,\s*p_status text,\s*p_note text/i);
  assert.match(reviewMigration, /SECURITY DEFINER/i);
  assert.match(reviewMigration, /i\.tenant_id = p_tenant_id/i);
  assert.match(reviewMigration, /manager\.user_id = auth\.uid\(\)/i);
  assert.match(reviewMigration, /manager\.status = 'active'/i);
  assert.match(reviewMigration, /manager\.role IN \('owner', 'admin'\)/i);
  assert.match(reviewMigration, /VALUES \(v_inquiry\.tenant_id, v_inquiry\.applicant_name, v_inquiry\.sport_type, 'inactive'\)/i);
  assert.match(reviewMigration, /sports_public_inquiry_decisions/i);
  assert.match(reviewMigration, /GRANT EXECUTE[\s\S]*TO authenticated, service_role/i);
});

test("admin API scopes inquiry reads and decisions to the active tenant", () => {
  assert.match(reviewRoute, /canManageMemberships\(context\.role\)/);
  assert.match(reviewRoute, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(reviewRoute, /p_tenant_id:\s*context\.tenantId/);
  assert.match(reviewRoute, /review_sports_public_inquiry/);
});

test("public intake validates consent and delegates canonical selection to the RPC", () => {
  assert.match(publicRoute, /!consent/);
  assert.match(publicRoute, /isMinor[\s\S]*guardianConsent/);
  assert.match(publicRoute, /submit_sports_public_inquiry_with_catalogue/);
  assert.match(publicRoute, /p_sport_catalogue_id:\s*sportCatalogueId/);
  assert.match(publicRoute, /text\(body\.website\)/);
  assert.match(catalogueRoute, /list_public_sports_catalogue/);
  assert.match(registrationForm, /sports\.slice\(0, 8\)/);
  assert.doesNotMatch(registrationForm, /const quickSports =/);
});

test("intake throttling and member activation remain separate", () => {
  assert.match(intakeMigration, />= 3/);
  assert.match(intakeMigration, /interval '24 hours'/);
  assert.match(inquiryPage, /action:\s*"identity_review"/);
  assert.match(inquiryPage, /membership_activated_at/);
  assert.match(inquiryPage, /پرونده تا تکمیل فرایند عضویت و اتصال امن حساب، غیرفعال باقی می‌ماند/);
});


test("inquiry queue exposes document readiness and explains activation gates", () => {
  assert.match(reviewRoute, /sports_member_identity_documents/);
  assert.match(reviewRoute, /identity_document_status/);
  assert.match(reviewRoute, /guardian_consent_document_status/);
  assert.match(reviewRoute, /approved guardian consent/);
  assert.match(reviewRoute, /approved identity document/);
  assert.match(inquiryPage, /رفتن به صف بررسی مدارک هویتی/);
  assert.match(inquiryPage, /item\.identity_document_status !== "approved"/);
  assert.match(inquiryPage, /item\.guardian_consent_document_status !== "approved"/);
});
