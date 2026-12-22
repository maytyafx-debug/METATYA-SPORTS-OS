import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(
  new URL("../supabase/migrations/20261222191700_sports_membership_renewal_review_rpc.sql", import.meta.url),
  "utf8",
);
const renewalApi = readFileSync(
  new URL("../app/api/sports/membership-renewals/route.ts", import.meta.url),
  "utf8",
);

test("membership renewal review has tenant-scoped audited RPC and protected expiry fields", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS membership_expires_at date/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS review_note text/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.review_sports_membership_renewal/);
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /manager\.role IN \('owner', 'admin'\)/);
  assert.match(migration, /manager\.status = 'active'/);
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /request_row\.status NOT IN \('pending', 'under_review'\)/);
  assert.match(migration, /membership_expires_at = p_membership_expires_at/);
  assert.match(migration, /reviewed_by = auth\.uid\(\)/);
  assert.match(migration, /REVOKE UPDATE ON TABLE public\.sports_membership_renewal_requests/);
  assert.match(migration, /REVOKE UPDATE \(membership_expires_at\) ON TABLE public\.sports_members/);
  assert.match(renewalApi, /rpc\("review_sports_membership_renewal"/);
  assert.match(renewalApi, /membership_expires_at/);
  assert.match(renewalApi, /review_note/);
});
