import assert from "node:assert/strict";
import test from "node:test";
import {
  canCreateEvent,
  canCreateMember,
  canCreateResult,
  canManageMemberships,
  canReadEvents,
  canReadMembers,
  canReadResults,
  hasTenantCapability,
} from "../lib/tenancy/permissions.ts";

test("application capabilities match the database RLS contract", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(canReadMembers(role), true);
    assert.equal(canReadEvents(role), true);
    assert.equal(canReadResults(role), true);
    assert.equal(canCreateMember(role), true);
    assert.equal(canCreateEvent(role), true);
    assert.equal(canCreateResult(role), true);
    assert.equal(canManageMemberships(role), true);
  }

  assert.equal(canReadMembers("referee"), true);
  assert.equal(canReadEvents("referee"), true);
  assert.equal(canReadResults("referee"), true);
  assert.equal(canCreateMember("referee"), false);
  assert.equal(canCreateEvent("referee"), false);
  assert.equal(canCreateResult("referee"), true);
  assert.equal(canManageMemberships("referee"), false);

  for (const role of ["coach", "staff", "member"]) {
    assert.equal(canReadMembers(role), false);
    assert.equal(canReadEvents(role), false);
    assert.equal(canReadResults(role), false);
    assert.equal(canCreateMember(role), false);
    assert.equal(canCreateEvent(role), false);
    assert.equal(canCreateResult(role), false);
    assert.equal(canManageMemberships(role), false);
  }
});

test("client-facing roles cannot hard-delete operational records", () => {
  for (const role of ["owner", "admin", "referee", "coach", "staff", "member"]) {
    assert.equal(hasTenantCapability(role, "members:delete"), false);
    assert.equal(hasTenantCapability(role, "events:delete"), false);
    assert.equal(hasTenantCapability(role, "results:delete"), false);
  }
});

test("volleyball write capabilities match the database INSERT policies exactly", () => {
  const expected: Record<string, string[]> = {
    "volleyball:competitions:create": ["owner", "admin", "staff"],
    "volleyball:competition_teams:create": ["owner", "admin", "staff", "coach"],
    "volleyball:rosters:create": ["owner", "admin", "staff", "coach"],
  };
  const roles = ["owner", "admin", "referee", "coach", "staff", "member"];
  for (const [capability, allowed] of Object.entries(expected)) {
    for (const role of roles) {
      assert.equal(
        hasTenantCapability(role, capability as never),
        allowed.includes(role),
        `${capability} for ${role}`,
      );
    }
  }
});

test("volleyball capabilities do not widen member, event or result access for staff or coach", () => {
  for (const role of ["staff", "coach"]) {
    assert.equal(canReadMembers(role), false);
    assert.equal(canCreateMember(role), false);
    assert.equal(canReadEvents(role), false);
    assert.equal(canCreateEvent(role), false);
    assert.equal(canReadResults(role), false);
    assert.equal(canCreateResult(role), false);
    assert.equal(canManageMemberships(role), false);
  }
});

test("unknown or malformed roles are denied by default", () => {
  assert.equal(hasTenantCapability("superuser", "members:read"), false);
  assert.equal(hasTenantCapability("", "results:create"), false);
  assert.equal(hasTenantCapability("OWNER", "memberships:manage"), false);
});
