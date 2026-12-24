import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const invitationApi = readFileSync(
  new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url),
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
  assert.match(
    adminPage,
    /item\.identity_review_status !== "verified" && <button[\s\S]{0,300}?item\.status === "active" \? "ثبت بررسی هویت"/,
  );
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
