// Isolated checks for shared, non-specialist modules only.
import test from "node:test";
import assert from "node:assert/strict";
import {
  canReadOrganization,
  canManageOrganization,
  canManageDocuments,
  canReadAssets,
  canCreateAssets,
  canUpdateAssets,
  canArchiveAssets,
  canReadFinance,
  canReadSettings,
} from "../lib/tenancy/permissions.ts";

test("owner and admin can manage shared public modules", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(canReadOrganization(role), true);
    assert.equal(canManageOrganization(role), true);
    assert.equal(canManageDocuments(role), true);
    assert.equal(canReadAssets(role), true);
    assert.equal(canCreateAssets(role), true);
    assert.equal(canUpdateAssets(role), true);
    assert.equal(canArchiveAssets(role), true);
    assert.equal(canReadFinance(role), true);
    assert.equal(canReadSettings(role), true);
  }
});

test("staff can read organization and manage assets without archive rights", () => {
  assert.equal(canReadOrganization("staff"), true);
  assert.equal(canManageOrganization("staff"), false);
  assert.equal(canReadAssets("staff"), true);
  assert.equal(canCreateAssets("staff"), true);
  assert.equal(canUpdateAssets("staff"), true);
  assert.equal(canArchiveAssets("staff"), false);
});

test("documents, finance and settings are denied to non-admin roles", () => {
  for (const role of ["staff", "coach", "referee", "member", "unknown", ""]) {
    assert.equal(canManageDocuments(role), false);
    assert.equal(canReadFinance(role), false);
    assert.equal(canReadSettings(role), false);
  }
});

test("unknown roles cannot access shared organization modules", () => {
  for (const role of ["unknown", "", "OWNER"]) {
    assert.equal(canReadOrganization(role), false);
    assert.equal(canManageOrganization(role), false);
    assert.equal(canReadAssets(role), false);
    assert.equal(canCreateAssets(role), false);
    assert.equal(canUpdateAssets(role), false);
    assert.equal(canArchiveAssets(role), false);
  }
});
