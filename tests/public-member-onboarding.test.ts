import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const inquiryPage = readFileSync(new URL("../app/inquiries/page.tsx", import.meta.url), "utf8");
const inquiryApi = readFileSync(new URL("../app/api/sports/public-inquiries/route.ts", import.meta.url), "utf8");
const inviteApi = readFileSync(new URL("../app/api/sports/member-accounts/invite/route.ts", import.meta.url), "utf8");
const acceptApi = readFileSync(new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url), "utf8");
const acceptPage = readFileSync(new URL("../app/portal/accept-invitation/page.tsx", import.meta.url), "utf8");
const grantMigration = readFileSync(new URL("../supabase/migrations/20261225134000_member_public_inquiry_status_insert_grant.sql", import.meta.url), "utf8");
const memberAccountPage = readFileSync(new URL("../app/portal/account/page.tsx", import.meta.url), "utf8");

test("public inquiry manager can invite an approved applicant to the existing inactive member file", () => {
  assert.match(inquiryPage, /دعوت ورزشکار برای تکمیل مدارک/);
  assert.match(inquiryPage, /member_id: inquiry\.created_member_id/);
  assert.match(inquiryPage, /email_ownership_confirmed: true/);
  assert.match(inquiryApi, /account_linked: linkedMemberIds\.has/);
});

test("invitation endpoint is manager-only and prevents duplicate account links", () => {
  assert.match(inviteApi, /canManageMemberships\(context\.role\)/);
  assert.match(inviteApi, /inviteUserByEmail/);
  assert.match(inviteApi, /email_ownership_confirmed !== true/);
  assert.match(inviteApi, /sports_member_accounts/);
});

test("inactive sports member files may accept an account invitation without activating sports membership", () => {
  assert.match(acceptApi, /select\("id,status"\)/);
  assert.doesNotMatch(acceptApi, /eq\("status", "active"\)\.maybeSingle\(\)/);
  assert.match(acceptApi, /member_status: member\.status/);
  assert.match(acceptPage, /عضویت ورزشی تا بررسی و تأیید مدارک غیرفعال می‌ماند/);
  assert.match(memberAccountPage, /uploadIdentityDocument/);
});

test("public inquiry approval has the narrow status-column privilege while RLS remains authoritative", () => {
  assert.match(grantMigration, /GRANT INSERT \(status\) ON TABLE public\.sports_members TO authenticated/i);
  assert.doesNotMatch(grantMigration, /SECURITY DEFINER|DISABLE ROW LEVEL SECURITY|TO anon|TO PUBLIC/i);
});
