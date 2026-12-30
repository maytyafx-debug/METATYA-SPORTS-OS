import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const review = read("../supabase/migrations/20261228090000_public_inquiry_tenant_scoped_review_rpc.sql");
const member = read("../supabase/migrations/20261228140000_member_profile_edit_compatibility.sql");

test("public inquiry review is tenant-scoped and restricted to active managers", () => {
  assert.match(review, /SECURITY DEFINER/i);
  assert.match(review, /i\.tenant_id = p_tenant_id/i);
  assert.match(review, /manager\.user_id = auth\.uid\(\)/i);
  assert.match(review, /manager\.status = 'active'/i);
  assert.match(review, /manager\.role IN \('owner', 'admin'\)/i);
  assert.match(review, /FOR UPDATE/i);
  assert.match(review, /sports_public_inquiry_decisions/i);
  assert.match(review, /idempotent\x27, true/i);
  assert.match(review, /closed inquiry cannot be changed/i);
});

test("approval creates an inactive member and does not activate the account", () => {
  assert.match(review, /VALUES \(v_inquiry\.tenant_id, v_inquiry\.applicant_name, v_inquiry\.sport_type, 'inactive'\)/i);
  assert.match(review, /created_member_id/i);
});

test("member edit migration restores audited reason enforcement without deleting data", () => {
  assert.match(member, /ADD COLUMN IF NOT EXISTS change_reason text/i);
  assert.match(member, /enforce_sports_member_change_reason/i);
  assert.match(member, /GRANT UPDATE \(change_reason\).*TO authenticated/i);
  assert.doesNotMatch(member, /\bDROP\s+TABLE\b|\bDELETE\s+FROM\b/i);
});
