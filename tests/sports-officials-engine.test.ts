import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateOfficialEligibility,
  hasOfficialScheduleConflict,
  validateUnitRoleComposition,
} from "../lib/sports/officials/eligibility.ts";
import { volleyballOfficialPolicy } from "../lib/sports/officials/policies/volleyball.ts";
import type { OfficialCandidate, OfficialUnit, SportOfficialPolicy } from "../lib/sports/officials/types.ts";

const unit: OfficialUnit = {
  tenantId: "tenant-a",
  sportKey: "volleyball",
  startsAt: "2026-12-10T10:00:00.000Z",
  endsAt: "2026-12-10T12:00:00.000Z",
};

const candidate: OfficialCandidate = {
  tenantId: "tenant-a",
  memberId: "member-a",
  profileStatus: "active",
  memberStatus: "active",
  gradeCode: "grade-1",
  permittedSportKeys: ["volleyball"],
  cardValidUntil: "2026-12-31",
  credentialCodes: ["indoor-court"],
};

test("uses the shared policy role catalogue for volleyball", () => {
  assert.equal(volleyballOfficialPolicy.roles.some((role) => role.code === "first_referee"), true);
  assert.equal(volleyballOfficialPolicy.roles.some((role) => role.code === "scorer"), true);
});

test("accepts an active same-tenant official permitted for the sport", () => {
  assert.deepEqual(evaluateOfficialEligibility({
    candidate, unit, policy: volleyballOfficialPolicy, roleCode: "first_referee",
  }), { eligible: true });
});

test("rejects a role not declared by the selected sport policy", () => {
  const result = evaluateOfficialEligibility({
    candidate, unit, policy: volleyballOfficialPolicy, roleCode: "timekeeper",
  });
  assert.equal(result.eligible, false);
});

test("rejects cross-tenant, inactive and unpermitted candidates", () => {
  const result = evaluateOfficialEligibility({
    candidate: { ...candidate, tenantId: "tenant-b", profileStatus: "suspended", permittedSportKeys: [] },
    unit, policy: volleyballOfficialPolicy, roleCode: "first_referee",
  });
  assert.equal(result.eligible, false);
  if (!result.eligible) assert.equal(result.reasons.length >= 3, true);
});

test("applies grade, card expiry and credential requirements only when the sport policy requires them", () => {
  const policy: SportOfficialPolicy = {
    ...volleyballOfficialPolicy,
    gradeRanks: { novice: 1, senior: 3 },
    roles: [{
      code: "chief",
      label: "داور ارشد",
      minGradeRank: 2,
      requiresCurrentCard: true,
      requiredCredentialCodes: ["safety"],
    }],
  };
  const result = evaluateOfficialEligibility({
    candidate: { ...candidate, gradeCode: "novice", cardValidUntil: "2026-12-01", credentialCodes: [] },
    unit, policy, roleCode: "chief",
  });
  assert.equal(result.eligible, false);
  if (!result.eligible) assert.equal(result.reasons.length, 3);
});

test("enforces sport-specific role counts and incompatible role pairs", () => {
  const policy: SportOfficialPolicy = {
    ...volleyballOfficialPolicy,
    roles: [
      { code: "chief", label: "ارشد", minAssignments: 1, maxAssignments: 1 },
      { code: "reviewer", label: "بازبین", maxAssignments: 1 },
    ],
    incompatibleRolePairs: [["chief", "reviewer"]],
  };
  const result = validateUnitRoleComposition(policy, [
    { memberId: "same-person", roleCode: "chief" },
    { memberId: "same-person", roleCode: "reviewer" },
  ]);
  assert.equal(result.eligible, false);
  if (!result.eligible) assert.equal(result.reasons.length, 1);
});

test("rejects duplicate assignment of the same person to the same role", () => {
  const result = validateUnitRoleComposition(volleyballOfficialPolicy, [
    { memberId: "same-person", roleCode: "first_referee" },
    { memberId: "same-person", roleCode: "first_referee" },
  ]);
  assert.equal(result.eligible, false);
  if (!result.eligible) {
    assert.equal(result.reasons.some((reason) => reason.includes("بیش از یک‌بار")), true);
  }
});

test("detects overlapping appointments but permits adjacent time slots", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-a",
    startsAt: "2026-12-10T11:00:00.000Z", endsAt: "2026-12-10T13:00:00.000Z",
    status: "accepted" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), true);
  assert.equal(hasOfficialScheduleConflict({
    memberId: "member-a",
    unit: { ...unit, startsAt: "2026-12-10T13:00:00.000Z", endsAt: "2026-12-10T14:00:00.000Z" },
    existing,
  }), false);
});

test("does not treat declined or cancelled appointments as scheduling conflicts", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-a",
    startsAt: "2026-12-10T10:30:00.000Z", endsAt: "2026-12-10T11:30:00.000Z",
    status: "declined" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), false);
});


test("does not report a conflict for another tenant's appointment", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-b",
    startsAt: "2026-12-10T10:30:00.000Z", endsAt: "2026-12-10T11:30:00.000Z",
    status: "accepted" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), false);
});

test("does not treat a replaced appointment as a scheduling conflict", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-a",
    startsAt: "2026-12-10T10:30:00.000Z", endsAt: "2026-12-10T11:30:00.000Z",
    status: "replaced" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), false);
});

test("fails closed when the requested appointment interval is malformed", () => {
  assert.equal(hasOfficialScheduleConflict({
    memberId: "member-a",
    unit: { ...unit, startsAt: "not-a-date" },
    existing: [],
  }), true);
  assert.equal(hasOfficialScheduleConflict({
    memberId: "member-a",
    unit: { ...unit, endsAt: unit.startsAt },
    existing: [],
  }), true);
});

test("fails closed for malformed overlapping appointment data in the same tenant", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-a",
    startsAt: "invalid", endsAt: "2026-12-10T11:30:00.000Z",
    status: "assigned" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), true);
});

test("a proposed appointment does not reserve the schedule until assigned", () => {
  const existing = [{
    memberId: "member-a", tenantId: "tenant-a",
    startsAt: "2026-12-10T10:30:00.000Z", endsAt: "2026-12-10T11:30:00.000Z",
    status: "proposed" as const,
  }];
  assert.equal(hasOfficialScheduleConflict({ memberId: "member-a", unit, existing }), false);
});
