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
