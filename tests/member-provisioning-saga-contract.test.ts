import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const provisionApi = readFileSync(new URL("../app/api/sports/member-accounts/provision/route.ts", import.meta.url), "utf8");
const memberAccessPage = readFileSync(new URL("../app/member-access/page.tsx", import.meta.url), "utf8");
const recoveryApi = readFileSync(new URL("../app/api/sports/member-accounts/provision/recover/route.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261227200000_durable_member_provisioning_saga.sql", import.meta.url), "utf8");
const acceptApi = readFileSync(new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url), "utf8");

test("provisioning validates ordinary email addresses with whitespace-aware syntax", () => {
  assert.ok(provisionApi.includes(String.raw`const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;`));
});

test("provisioning persists a tenant-scoped operation before external Auth invitation", () => {
  const operationStart = provisionApi.indexOf('admin.rpc("start_sports_member_provisioning_operation"');
  const invitation = provisionApi.indexOf("auth.admin.inviteUserByEmail");
  assert.ok(operationStart >= 0 && invitation > operationStart);
  assert.match(provisionApi, /admin\.rpc\("start_sports_member_provisioning_operation"/);
  assert.match(provisionApi, /admin\.rpc\("transition_sports_member_provisioning_operation"/);
  assert.match(provisionApi, /idempotency_key: idempotencyKey/);
  assert.match(provisionApi, /\.eq\("tenant_id", context\.tenantId\)\.eq\("idempotency_key", idempotencyKey\)/);
  assert.match(provisionApi, /existingOperation/);
});

test("repeated requests never send a second invitation and expose operation status", () => {
  assert.match(provisionApi, /if \(existingOperation\)/);
  assert.match(provisionApi, /status: existingOperation\.state === "completed" \? 200 : 202/);
  assert.match(provisionApi, /export async function GET/);
  assert.match(provisionApi, /\.eq\("id", operationId\)\.eq\("tenant_id", context\.tenantId\)/);
});

test("partial failures preserve Auth identity and tenant membership for review", () => {
  assert.doesNotMatch(provisionApi, /auth\.admin\.deleteUser/);
  assert.doesNotMatch(provisionApi, /from\("sports_tenant_memberships"\)\.delete/);
  assert.match(provisionApi, /state: "needs_review"/);
  assert.match(provisionApi, /errorCode: "tenant_membership_conflict"/);
  assert.match(provisionApi, /errorCode: "member_account_link_conflict"/);
});

test("tenant membership invitation remains separate from sports membership activation", () => {
  assert.match(provisionApi, /role: "member", status: "invited"/);
  assert.doesNotMatch(provisionApi, /from\("sports_members"\)[\s\S]{0,300}?\.update\(/);
});

test("provisioning events are append-only and client roles cannot read operations", () => {
  assert.match(migration, /BEFORE UPDATE OR DELETE ON public\.sports_member_provisioning_events/);
  assert.match(migration, /REVOKE ALL ON public\.sports_member_provisioning_operations FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON public\.sports_member_provisioning_operations TO service_role/);
  assert.match(migration, /UNIQUE \(tenant_id, idempotency_key\)/);
  assert.match(migration, /WHERE state <> 'completed'/);
  assert.ok(migration.includes("CREATE OR REPLACE FUNCTION public.start_sports_member_provisioning_operation"));
  assert.ok(migration.includes("CREATE OR REPLACE FUNCTION public.transition_sports_member_provisioning_operation"));
  assert.ok(migration.includes("CREATE OR REPLACE FUNCTION public.claim_sports_member_provisioning_recovery"));
  assert.ok(migration.includes("recovery_claim_expires_at"));
  assert.ok(migration.includes("CREATE OR REPLACE FUNCTION public.accept_sports_member_invitation"));
  assert.ok(migration.includes("sports_member_provisioning_invitation_accepted_once_idx"));
  assert.ok(migration.includes("IF v_status NOT IN ('invited','active')"));
  assert.ok(migration.includes("IF v_status='invited' THEN"));
  assert.match(acceptApi, /const alreadyActive = membership\.status === "active"/);
  assert.doesNotMatch(acceptApi, /if \(membership\.status === "active"\)[\s\S]{0,120}?return/);
  assert.match(acceptApi, /rpc\("accept_sports_member_invitation"/);
  assert.match(migration, /invitation_accepted/);
});

test("admin UI retains the same idempotency key after uncertain failures", () => {
  assert.match(memberAccessPage, /provisioningKey \|\| crypto\.randomUUID\(\)/);
  assert.match(memberAccessPage, /idempotency_key: requestKey/);
  assert.match(memberAccessPage, /if \(payload\.state === "completed"\)/);
});

test("recovery reconciles Auth metadata and resumes membership and link stages", () => {
  assert.match(recoveryApi, /admin\.auth\.admin\.listUsers/);
  assert.match(recoveryApi, /claim_sports_member_provisioning_recovery/);
  assert.match(recoveryApi, /p_claim_token: claimToken/);
  assert.match(recoveryApi, /invited_tenant_id === operation\.tenant_id/);
  assert.match(recoveryApi, /invited_member_id === operation\.member_id/);
  assert.match(recoveryApi, /operation\.state === "invite_created"/);
  assert.match(recoveryApi, /operation\.state === "membership_created"/);
  assert.match(recoveryApi, /sports_tenant_memberships/);
  assert.match(recoveryApi, /sports_member_accounts/);
  assert.doesNotMatch(recoveryApi, /auth\.admin\.deleteUser/);
});

test("recovery never re-sends an invitation when Auth identity cannot be reconciled", () => {
  assert.match(recoveryApi, /auth_identity_not_found/);
  assert.match(recoveryApi, /برای جلوگیری از دعوت تکراری، ارسال مجدد انجام نشد/);
  assert.doesNotMatch(recoveryApi, /inviteUserByEmail/);
  assert.match(memberAccessPage, /provision\/recover/);
  assert.match(memberAccessPage, /بررسی و بازیابی امن عملیات/);
});
