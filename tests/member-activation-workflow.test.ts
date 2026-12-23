import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const admin = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const membersApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const identityAdmin = readFileSync(new URL("../app/admin/identity-documents/page.tsx", import.meta.url), "utf8");
const identityApi = readFileSync(new URL("../app/api/sports/member-identity-documents/route.ts", import.meta.url), "utf8");
const activationMigration = readFileSync(new URL("../supabase/migrations/20261222170000_membership_payment_activation_gate.sql", import.meta.url), "utf8");

test("member activation UI separates identity verification from paid activation", () => {
  assert.match(admin, /reviewMemberIdentity\(item,"verified",false\)/);
  assert.match(admin, /reviewMemberIdentity\(item,"verified",true\)/);
  assert.match(admin, /item\.identity_review_status === "verified"/);
});

test("activation API fails closed unless a paid invoice with receipt reference exists", () => {
  assert.match(membersApi, /sports_member_dues_invoices/);
  assert.match(membersApi, /\.eq\("status", "paid"\)/);
  assert.match(membersApi, /\.not\("paid_at", "is", null\)/);
  assert.match(membersApi, /\.neq\("receipt_reference", ""\)/);
  assert.match(membersApi, /status: 503/);
});

test("manager can upload identity documents for existing member records", () => {
  assert.match(identityAdmin, /MANAGER DOCUMENT INTAKE/);
  assert.match(identityAdmin, /new FormData\(\)/);
  assert.match(identityAdmin, /form\.set\("member_id", uploadMemberId\)/);
  assert.match(identityAdmin, /method: "POST"/);
  assert.match(identityApi, /if \(manager\)/);
});

test("database activation rule requires a verified paid invoice", () => {
  assert.match(activationMigration, /status='paid'/);
  assert.match(activationMigration, /paid_at IS NOT NULL/);
  assert.match(activationMigration, /receipt_reference/);
});

const invitationApi = readFileSync(new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url), "utf8");
const inviteApi = readFileSync(new URL("../app/api/sports/member-accounts/invite/route.ts", import.meta.url), "utf8");
const athleteAccountPage = readFileSync(new URL("../app/portal/account/page.tsx", import.meta.url), "utf8");

test("inactive athletes can accept account invitations to access their ID card and upload identity documents", () => {
  assert.match(invitationApi, /select\("id,status"\)/);
  assert.doesNotMatch(invitationApi, /eq\("status", "active"\)\.maybeSingle\(\);\s*\n\s*if \(memberError\)/);
  assert.match(invitationApi, /member_status: member\.status/);
  assert.match(athleteAccountPage, /کارت دیجیتال ورزشکار/);
  assert.match(athleteAccountPage, /uploadIdentityDocument/);
});

test("owner/admin can securely invite an athlete account linked to an existing record", () => {
  assert.match(inviteApi, /canManageMemberships\(context\.role\)/);
  assert.match(inviteApi, /inviteUserByEmail/);
  assert.match(inviteApi, /listUsers\(\{ page, perPage: 1000 \}\)/);
  assert.match(inviteApi, /email_confirmed_at/);
  assert.match(inviteApi, /linked_existing_account: true/);
  assert.match(inviteApi, /sports_member_accounts/);
  assert.match(inviteApi, /role: "member"/);
  assert.match(inviteApi, /status: "invited"/);
  assert.match(identityAdmin, /ایجاد دسترسی پنل ورزشکار/);
});
