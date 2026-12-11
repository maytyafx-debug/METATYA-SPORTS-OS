import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync("app/api/sports/memberships/route.ts", "utf8");
const page = readFileSync("app/admin/memberships/page.tsx", "utf8");
const migration = readFileSync("supabase/migrations/20261212100000_owner_membership_management_audit.sql", "utf8");
const dashboard = readFileSync("app/admin/page.tsx", "utf8");

test("membership management API is owner-only and tenant-scoped", () => {
  assert.match(api, /context\.role !== "owner"/);
  assert.match(api, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(api, /\.eq\("id", membershipId\)/);
  assert.match(page, /x-tenant-id/);
});

test("owner transfer, self-lockout, and owner-row edits are blocked", () => {
  assert.match(api, /ROLES = \["admin", "referee", "coach", "staff", "member"\]/);
  assert.match(api, /current\.role === "owner"/);
  assert.match(api, /current\.user_id === context\.user\.id/);
  assert.match(api, /\.neq\("role", "owner"\)/);
});

test("only active or suspended non-owner memberships can be changed", () => {
  assert.match(api, /current\.status !== "active" && current\.status !== "suspended"/);
  assert.match(api, /if \(hasRole && hasStatus\)/);
  assert.match(page, /row\.status === "active" \|\| row\.status === "suspended"/);
});

test("database RLS independently restricts membership updates to owners", () => {
  assert.match(migration, /CREATE POLICY sports_tenant_memberships_update_owner/);
  assert.match(migration, /ARRAY\['owner'\]::text\[\]/);
  assert.match(migration, /DROP POLICY IF EXISTS sports_tenant_memberships_update_admin/);
  assert.doesNotMatch(migration, /CREATE POLICY sports_tenant_memberships_update_admin/);
});

test("successful role or status updates create immutable audit history", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.sports_tenant_membership_audit/);
  assert.match(migration, /AFTER UPDATE OF role, status/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(api, /sports_tenant_membership_audit/);
});

test("owner dashboard exposes the management page only to owner memberships", () => {
  assert.match(dashboard, /selected\?\.role === "owner"/);
  assert.match(dashboard, /href="\/admin\/memberships"/);
});
