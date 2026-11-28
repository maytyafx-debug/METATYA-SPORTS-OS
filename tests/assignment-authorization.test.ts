import assert from "node:assert/strict";
import test from "node:test";
import { authorizeSportsOperation, type ScopedAssignment, type SportsAuthorizationInput } from "../lib/tenancy/assignment-authorization.ts";

const NOW = "2026-11-28T12:00:00.000Z";
const base: SportsAuthorizationInput = {
  tenantId: "tenant-a", resourceTenantId: "tenant-a", userId: "user-1",
  tenantRole: "coach", tenantMembershipActive: true, scope: "team",
  scopeId: "team-1", operation: "team_rosters:read", now: NOW,
};
const assignment = (overrides: Partial<ScopedAssignment> = {}): ScopedAssignment => ({
  tenantId: "tenant-a", userId: "user-1", scope: "team", scopeId: "team-1",
  assignmentRole: "head_coach", status: "active",
  validFrom: "2026-01-01T00:00:00.000Z", validUntil: null, ...overrides,
});

test("active head coach receives only the assigned team roster capability", () => {
  assert.deepEqual(authorizeSportsOperation(base, [assignment()]), { allowed: true, via: "assignment" });
});

test("unassigned coach is denied", () => {
  assert.deepEqual(authorizeSportsOperation(base, []), { allowed: false, reason: "assignment_required" });
});

test("assignment to another team does not authorize this team", () => {
  assert.deepEqual(authorizeSportsOperation(base, [assignment({ scopeId: "team-2" })]), { allowed: false, reason: "assignment_required" });
});

test("assignment in another tenant does not authorize this tenant", () => {
  assert.deepEqual(authorizeSportsOperation(base, [assignment({ tenantId: "tenant-b" })]), { allowed: false, reason: "assignment_required" });
});

test("revoked, ended, future and expired assignments are denied", () => {
  const inactive = [
    assignment({ status: "revoked" }),
    assignment({ status: "ended" }),
    assignment({ validFrom: "2027-01-01T00:00:00.000Z" }),
    assignment({ validUntil: "2026-11-28T11:59:59.000Z" }),
  ];
  for (const item of inactive) {
    assert.deepEqual(authorizeSportsOperation(base, [item]), { allowed: false, reason: "assignment_inactive" });
  }
});

test("assignment role cannot grant operations outside its capability set", () => {
  const input = { ...base, operation: "team_rosters:manage" as const };
  assert.deepEqual(authorizeSportsOperation(input, [assignment({ assignmentRole: "analyst" })]), { allowed: false, reason: "assignment_role_mismatch" });
});

test("tenant role must be compatible with the assignment role", () => {
  const input = { ...base, tenantRole: "staff" };
  assert.deepEqual(authorizeSportsOperation(input, [assignment({ assignmentRole: "head_coach" })]), { allowed: false, reason: "assignment_required" });
});

test("referee assignment is match-scoped and cannot authorize another match", () => {
  const input: SportsAuthorizationInput = { ...base, tenantRole: "referee", scope: "match", scopeId: "match-1", operation: "match_results:submit" };
  const referee = assignment({ scope: "match", scopeId: "match-1", assignmentRole: "referee" });
  assert.equal(authorizeSportsOperation(input, [referee]).allowed, true);
  assert.deepEqual(authorizeSportsOperation({ ...input, scopeId: "match-2" }, [referee]), { allowed: false, reason: "assignment_required" });
});

test("competition registrar is limited to competition entry operations", () => {
  const input: SportsAuthorizationInput = { ...base, tenantRole: "staff", scope: "competition", scopeId: "competition-1", operation: "competition_entries:manage" };
  const registrar = assignment({ scope: "competition", scopeId: "competition-1", assignmentRole: "registrar" });
  assert.equal(authorizeSportsOperation(input, [registrar]).allowed, true);
  assert.deepEqual(authorizeSportsOperation({ ...input, operation: "match_results:submit" }, [registrar]), { allowed: false, reason: "assignment_role_mismatch" });
});

test("owner/admin override remains tenant-bound and requires active membership", () => {
  const owner = { ...base, tenantRole: "owner" };
  assert.deepEqual(authorizeSportsOperation(owner, []), { allowed: true, via: "tenant_admin" });
  assert.deepEqual(authorizeSportsOperation({ ...owner, resourceTenantId: "tenant-b" }, []), { allowed: false, reason: "tenant_mismatch" });
  assert.deepEqual(authorizeSportsOperation({ ...owner, tenantMembershipActive: false }, []), { allowed: false, reason: "inactive_membership" });
});

test("malformed assignment dates fail closed", () => {
  assert.deepEqual(authorizeSportsOperation(base, [assignment({ validFrom: "not-a-date" })]), { allowed: false, reason: "assignment_inactive" });
});
