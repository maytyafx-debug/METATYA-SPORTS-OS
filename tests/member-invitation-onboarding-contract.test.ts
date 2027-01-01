import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const invitationApi = readFileSync(
  new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url),
  "utf8",
);
const memberApi = readFileSync(
  new URL("../app/api/sports/members/route.ts", import.meta.url),
  "utf8",
);
const identityActivationMigration = readFileSync(
  new URL("../supabase/migrations/20270101060000_member_identity_activation_compatibility.sql", import.meta.url),
  "utf8",
);
const adminPage = readFileSync(
  new URL("../app/admin/page.tsx", import.meta.url),
  "utf8",
);
const invitationProvisionApi = readFileSync(
  new URL("../app/api/sports/member-accounts/provision/route.ts", import.meta.url),
  "utf8",
);
const memberAccessPage = readFileSync(
  new URL("../app/member-access/page.tsx", import.meta.url),
  "utf8",
);
const memberLinkRpcMigration = readFileSync(
  new URL("../supabase/migrations/20261224160000_restore_member_link_candidates_rpc.sql", import.meta.url),
  "utf8",
);

test("invited athlete can enter the portal before sports membership activation", () => {
  assert.match(invitationApi, /select\("id,status"\)[\s\S]*?maybeSingle\(\)/);
  assert.match(invitationApi, /member\.status === "suspended"/);
  assert.doesNotMatch(
    invitationApi,
    /from\("sports_members"\)[\s\S]{0,180}?\.eq\("status", "active"\)/,
  );
  assert.match(invitationApi, /\.update\(\{ status: "active" \}\)/);
  assert.doesNotMatch(invitationApi, /from\("sports_members"\)[\s\S]{0,240}?\.update\(/);
});

test("legacy active members retain a separate identity-review action", () => {
  assert.match(adminPage, /item\.identity_review_status !== "verified" && <>/);
  assert.match(adminPage, /item\.status === "active" \? "ثبت بررسی هویت"/);
  assert.match(adminPage, /مدرک هویتی تأییدشده/);
});

test("manager sends an email invitation and links the member before portal access", () => {
  assert.match(invitationProvisionApi, /auth\.admin\.inviteUserByEmail/);
  assert.match(invitationProvisionApi, /status: "invited"/);
  assert.match(invitationProvisionApi, /redirectTo:/);
  assert.match(invitationProvisionApi, /NEXT_PUBLIC_SITE_URL/);
  assert.match(invitationProvisionApi, /request\.nextUrl\.origin/);
  assert.doesNotMatch(invitationProvisionApi, /auth\.admin\.createUser/);
  assert.match(memberAccessPage, /ارسال دعوت‌نامه و اتصال پرونده/);
  assert.doesNotMatch(memberAccessPage, /initialPassword|emailOwnershipConfirmed/);
});

test("member account linking RPC is restored with manager and tenant scope", () => {
  assert.match(memberLinkRpcMigration, /CREATE OR REPLACE FUNCTION public\.list_sports_member_link_candidates\(p_tenant_id uuid\)/);
  assert.match(memberLinkRpcMigration, /SECURITY DEFINER/);
  assert.match(memberLinkRpcMigration, /manager\.user_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(memberLinkRpcMigration, /manager\.role IN \('owner', 'admin'\)/);
  assert.match(memberLinkRpcMigration, /target\.tenant_id = p_tenant_id/);
  assert.match(memberLinkRpcMigration, /REVOKE ALL ON FUNCTION[\s\S]*FROM PUBLIC, anon, authenticated/);
  assert.match(memberLinkRpcMigration, /GRANT EXECUTE ON FUNCTION[\s\S]*TO authenticated/);
});


test("manager activation is gated by approved identity documents and guardian consent", () => {
  assert.match(adminPage, /reviewMemberIdentity\(item,\s*"verified",\s*true\)/);
  assert.match(adminPage, /item\.status !== "active" && item\.identity_review_status === "verified"/);
  assert.match(adminPage, /approved_identity_document_types[\s\S]{0,220}national_id/);
  assert.match(memberApi, /action === "identity_review"[\s\S]*?review_sports_member_identity/);
  assert.match(identityActivationMigration, /approved identity document is required/);
  assert.match(identityActivationMigration, /approved guardian consent document is required/);
  assert.doesNotMatch(identityActivationMigration, /sports_member_invoices|sports_member_dues/);
});
