import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261217120000_sports_parent_organization_owner_management.sql", "utf8").toLowerCase();
const page = readFileSync("app/admin/organization/page.tsx", "utf8");

test("parent organization updates are owner-only and root-scoped", () => {
  assert.match(migration, /security definer/);
  assert.match(migration, /t\.parent_tenant_id is null/);
  assert.match(migration, /m\.role = 'owner'/);
  assert.match(migration, /m\.status = 'active'/);
  assert.match(migration, /auth\.uid\(\)/);
});

test("parent organization updates preserve stable identity and block unsafe suspension", () => {
  assert.match(migration, /set name = trim\(p_name\)/);
  assert.match(migration, /status = p_status/);
  assert.match(migration, /active child organizations must be suspended/);
  assert.doesNotMatch(migration, /set slug\s*=/);
  assert.doesNotMatch(migration, /delete from public\.sports_tenants/);
});

test("management UI only exposes parent controls to root owners", () => {
  assert.match(page, /const rootOwner = role === "owner" && selected\?\.sports_tenants\?\.parent_tenant_id === null/);
  assert.match(page, /\{rootOwner && <section className="content-panel">/);
  assert.match(page, /sports_update_parent_organization/);
  assert.match(page, /window\.confirm/);
});
