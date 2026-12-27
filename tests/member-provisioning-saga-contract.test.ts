import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const provisionApi = readFileSync(new URL("../app/api/sports/member-accounts/provision/route.ts", import.meta.url), "utf8");
const memberAccessPage = readFileSync(new URL("../app/member-access/page.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261227200000_durable_member_provisioning_saga.sql", import.meta.url), "utf8");

test("provisioning persists a tenant-scoped operation before external Auth invitation", () => {
  const operationInsert = provisionApi.indexOf('.from("sports_member_provisioning_operations")');
  const invitation = provisionApi.indexOf("auth.admin.inviteUserByEmail");
  assert.ok(operationInsert >= 0 && invitation > operationInsert);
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
});

test("admin UI retains the same idempotency key after uncertain failures", () => {
  assert.match(memberAccessPage, /provisioningKey \|\| crypto\.randomUUID\(\)/);
  assert.match(memberAccessPage, /idempotency_key: requestKey/);
  assert.match(memberAccessPage, /if \(payload\.state === "completed"\)/);
});
