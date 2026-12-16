import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const provision = readFileSync("app/api/sports/member-accounts/provision/route.ts", "utf8");
const accept = readFileSync("app/api/sports/member-accounts/accept-invitation/route.ts", "utf8");
const tenantAccept = readFileSync("app/api/sports/tenant-users/accept/route.ts", "utf8");
const page = readFileSync("app/portal/accept-invitation/page.tsx", "utf8");
const selfService = readFileSync("app/api/sports/member-self-service/route.ts", "utf8");
const adminDashboard = readFileSync("app/admin/page.tsx", "utf8");
const athleteAccountPage = readFileSync("app/portal/account/page.tsx", "utf8");

test("new invitations return to the tenant-scoped acceptance page", () => {
  assert.match(provision, /process\.env\.URL/);
  assert.match(provision, /process\.env\.SITE_NAME/);
  assert.match(provision, /isNetlifyDeployHost/);
  assert.match(provision, /redirectTo:\s*invitationRedirect\.toString\(\)/);
  assert.match(provision, /\.select\("id,full_name,status"\)/);
  assert.match(provision, /member\.status !== "active"/);
  assert.match(provision, /status:\s*"invited"/);
});

test("acceptance requires a verified authenticated identity and a tenant-scoped pending member invitation", () => {
  assert.match(accept, /supabase\.auth\.getUser\(\)/);
  assert.match(accept, /user\.email_confirmed_at/);
  assert.match(accept, /sports_tenants/);
  assert.match(accept, /\.eq\("tenant_id", tenantId\)/);
  assert.match(accept, /\.eq\("user_id", user\.id\)/);
  assert.match(accept, /\.eq\("role", "member"\)/);
  assert.match(accept, /\.eq\("status", "invited"\)/);
});

test("membership activation requires a matching linked active member record", () => {
  assert.match(accept, /sports_member_accounts/);
  assert.match(accept, /sports_members/);
  assert.match(accept, /\.eq\("status", "active"\)/);
  assert.match(accept, /\.update\(\{ status: "active" \}\)/);
  assert.match(accept, /\.eq\("status", "invited"\)/);
});

test("activation is idempotent for an already active, correctly linked member", () => {
  assert.match(accept, /membership\.status === "active"/);
  assert.match(accept, /already_active: true/);
});

test("tenant invitation acceptance is identity-bound and audited for every assignable role", () => {
  assert.match(tenantAccept, /supabase\.auth\.getUser\(\)/);
  assert.match(tenantAccept, /sports_tenant_memberships/);
  assert.match(tenantAccept, /\.eq\("user_id",user\.id\)/);
  assert.match(tenantAccept, /status!=="invited"/);
  assert.match(tenantAccept, /p_action:"accept"/);
});

test("athlete self-service remains unavailable until membership is active", () => {
  assert.match(selfService, /context\.role !== "member"/);
  assert.match(accept, /user\.email_confirmed_at/);
});

test("acceptance page validates invite token type and never trusts tenant metadata from user profile", () => {
  assert.match(page, /type !== "invite"/);
  assert.match(page, /verifyOtp\([\s\S]*token_hash:[\s\S]*type: "invite"/);
  assert.match(page, /x-tenant-id": tenantId/);
  assert.doesNotMatch(page, /user_metadata|app_metadata/);
});

test("athlete sets a personal password before membership activation", () => {
  const passwordUpdate = page.indexOf("supabase.auth.updateUser({ password })");
  const activationRequest = page.indexOf("/api/sports/tenant-users/accept");
  assert.ok(passwordUpdate >= 0, "acceptance page must let the athlete set a password");
  assert.ok(activationRequest > passwordUpdate, "membership activation must happen after password setup");
});

test("acceptance page wraps useSearchParams in a Suspense boundary for production rendering", () => {
  assert.match(page, /<Suspense[\s\S]*<AcceptAthleteInvitationContent\s*\/>[\s\S]*<\/Suspense>/);
});


test("athlete self-service selects only fields present in the live sports_members schema", () => {
  assert.ok(selfService.includes('.select("id,full_name,sport_type,membership_number,category,status")'));
  assert.doesNotMatch(selfService, /membership_expires_at/);
  assert.doesNotMatch(athleteAccountPage, /membership_expires_at/);
});

test("managers can explicitly activate an inactive member file before sending an account invitation", () => {
  assert.ok(adminDashboard.includes("async function activateMember(item: Member)"));
  assert.ok(adminDashboard.includes('status: "active"'));
  assert.ok(adminDashboard.includes('item.status === "inactive"'));
  assert.ok(adminDashboard.includes("فعال‌سازی"));
});
