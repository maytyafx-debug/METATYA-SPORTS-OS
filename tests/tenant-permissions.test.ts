import assert from "node:assert/strict";
import test from "node:test";
import * as permissionCapabilities from "../lib/tenancy/permissions.ts";
import {
  canArchiveMember,
  canCancelEvent,
  canCreateEvent,
  canCreateMember,
  canCreateResult,
  canManageMemberships,
  canManageDues,
  canArchivePersonnel,
  canCreatePersonnel,
  canReadPersonnel,
  canUpdatePersonnel,
  canReadEvents,
  canReadMembers,
  canReadResults,
  canUpdateEvent,
  canUpdateMember,
  canUpdateResult,
  canVoidResult,
} from "../lib/tenancy/permissions.ts";

test("owner and admin can manage tenant operational records within policy", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(canReadPersonnel(role), true);
    assert.equal(canCreatePersonnel(role), true);
    assert.equal(canUpdatePersonnel(role), true);
    assert.equal(canArchivePersonnel(role), true);
    assert.equal(canReadMembers(role), true);
    assert.equal(canReadEvents(role), true);
    assert.equal(canReadResults(role), true);
    assert.equal(canCreateMember(role), true);
    assert.equal(canCreateEvent(role), true);
    assert.equal(canCreateResult(role), true);
    assert.equal(canUpdateMember(role), true);
    assert.equal(canArchiveMember(role), true);
    assert.equal(canUpdateEvent(role), true);
    assert.equal(canCancelEvent(role), true);
    assert.equal(canUpdateResult(role), true);
    assert.equal(canManageMemberships(role), true);
    assert.equal(canManageDues(role), true);
  }
  assert.equal(canVoidResult("owner"), true);
  assert.equal(canVoidResult("admin"), false);
});

test("referees can record results but cannot edit or archive operational records", () => {
  assert.equal(canReadMembers("referee"), true);
  assert.equal(canReadEvents("referee"), true);
  assert.equal(canReadResults("referee"), true);
  assert.equal(canCreateMember("referee"), false);
  assert.equal(canCreateEvent("referee"), false);
  assert.equal(canCreateResult("referee"), true);
  assert.equal(canUpdateMember("referee"), false);
  assert.equal(canArchiveMember("referee"), false);
  assert.equal(canUpdateEvent("referee"), false);
  assert.equal(canCancelEvent("referee"), false);
  assert.equal(canUpdateResult("referee"), false);
  assert.equal(canVoidResult("referee"), false);
  assert.equal(canManageMemberships("referee"), false);
});

test("coaches and staff receive only their documented create/read/update scope", () => {
  assert.equal(canReadPersonnel("staff"), true);
  assert.equal(canCreatePersonnel("staff"), true);
  assert.equal(canUpdatePersonnel("staff"), true);
  assert.equal(canArchivePersonnel("staff"), false);
  for (const role of ["coach", "referee", "member"]) {
    assert.equal(canReadPersonnel(role), false);
    assert.equal(canCreatePersonnel(role), false);
    assert.equal(canUpdatePersonnel(role), false);
    assert.equal(canArchivePersonnel(role), false);
  }
  assert.equal(canReadMembers("coach"), true);
  assert.equal(canReadEvents("coach"), true);
  assert.equal(canReadResults("coach"), true);
  assert.equal(canCreateMember("coach"), false);
  assert.equal(canCreateEvent("coach"), true);
  assert.equal(canCreateResult("coach"), true);
  assert.equal(canUpdateMember("coach"), false);

  assert.equal(canReadMembers("staff"), true);
  assert.equal(canCreateMember("staff"), true);
  assert.equal(canUpdateMember("staff"), true);
  assert.equal(canArchiveMember("staff"), false);
  assert.equal(canCreateEvent("staff"), true);
  assert.equal(canCreateResult("staff"), true);
  assert.equal(canUpdateEvent("staff"), false);
  assert.equal(canUpdateResult("staff"), false);
  assert.equal(canManageMemberships("staff"), false);
});

test("members can read only event/result feeds, not the general member directory", () => {
  assert.equal(canReadMembers("member"), false);
  assert.equal(canReadEvents("member"), true);
  assert.equal(canReadResults("member"), true);
  assert.equal(permissionCapabilities.hasTenantCapability("member", "competitions:read"), true);
  assert.equal(permissionCapabilities.hasTenantCapability("member", "competitions:apply"), true);
  assert.equal(permissionCapabilities.hasTenantCapability("member", "competitions:review"), false);
  assert.equal(canCreateMember("member"), false);
  assert.equal(canCreateEvent("member"), false);
  assert.equal(canCreateResult("member"), false);
  assert.equal(canUpdateMember("member"), false);
  assert.equal(canCancelEvent("member"), false);
  assert.equal(canVoidResult("member"), false);
});

test("hard deletion is not exposed as an application capability", () => {
  for (const capability of ["canDeleteMember", "canDeleteEvent", "canDeleteResult"]) {
    assert.equal(capability in permissionCapabilities, false);
  }
});

test("unknown or malformed roles are denied by default", () => {
  assert.equal(canReadMembers("superuser"), false);
  assert.equal(canCreateResult(""), false);
  assert.equal(canManageMemberships("OWNER"), false);
  assert.equal(canManageDues("OWNER"), false);
});

test("only owner and admin can manage dues", () => {
  for (const role of ["staff", "coach", "referee", "member", "unknown", ""]) {
    assert.equal(canManageDues(role), false);
  }
});

test("organization, documents, assets, finance and settings capabilities follow least privilege", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(permissionCapabilities.canReadOrganization(role), true);
    assert.equal(permissionCapabilities.canManageOrganization(role), true);
    assert.equal(permissionCapabilities.canManageDocuments(role), true);
    assert.equal(permissionCapabilities.canReadAssets(role), true);
    assert.equal(permissionCapabilities.canCreateAssets(role), true);
    assert.equal(permissionCapabilities.canUpdateAssets(role), true);
    assert.equal(permissionCapabilities.canArchiveAssets(role), true);
    assert.equal(permissionCapabilities.canReadFinance(role), true);
    assert.equal(permissionCapabilities.canReadSettings(role), true);
  }
  assert.equal(permissionCapabilities.canReadOrganization("staff"), true);
  assert.equal(permissionCapabilities.canManageOrganization("staff"), false);
  assert.equal(permissionCapabilities.canReadAssets("staff"), true);
  assert.equal(permissionCapabilities.canCreateAssets("staff"), true);
  assert.equal(permissionCapabilities.canUpdateAssets("staff"), true);
  assert.equal(permissionCapabilities.canArchiveAssets("staff"), false);
  for (const role of ["staff", "coach", "referee", "member", "unknown", ""]) {
    assert.equal(permissionCapabilities.canManageDocuments(role), false);
    assert.equal(permissionCapabilities.canReadFinance(role), false);
    assert.equal(permissionCapabilities.canReadSettings(role), false);
  }
  for (const capability of ["canDeleteOrganizationUnit", "canDeleteDocument", "canDeleteAsset"]) {
    assert.equal(capability in permissionCapabilities, false);
  }
});
