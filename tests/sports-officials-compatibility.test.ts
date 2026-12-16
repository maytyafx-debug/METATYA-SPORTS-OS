import assert from "node:assert/strict";
import test from "node:test";
import {
  projectLegacyVolleyballOfficial,
  type LegacyVolleyballOfficial,
  type MemberAccountLink,
  type MemberRecord,
  type RefereeProfileRecord,
} from "../lib/sports/officials/compatibility.ts";

const legacy: LegacyVolleyballOfficial = {
  tenantId: "tenant-a",
  userId: "user-a",
  officialRole: "first_referee",
  status: "accepted",
};
const links: MemberAccountLink[] = [
  { tenantId: "tenant-a", memberId: "member-a", userId: "user-a" },
];
const members: MemberRecord[] = [
  { tenantId: "tenant-a", memberId: "member-a", status: "active" },
];
const profiles: RefereeProfileRecord[] = [
  {
    tenantId: "tenant-a",
    memberId: "member-a",
    profileStatus: "active",
    gradeCode: "national",
    permittedSportLabels: ["والیبال", "volleyball"],
    cardValidUntil: "2027-12-31",
  },
];
const permittedSportKeys = { "والیبال": "volleyball", "volleyball": "volleyball" };

test("projects a legacy volleyball user assignment through the existing member-account link", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members, refereeProfiles: profiles, permittedSportKeys,
  });
  assert.equal(result.compatible, true);
  if (result.compatible) {
    assert.equal(result.assignment.memberId, "member-a");
    assert.equal(result.assignment.userId, "user-a");
    assert.deepEqual(result.assignment.candidate.permittedSportKeys, ["volleyball"]);
    assert.equal(result.assignment.roleCode, "first_referee");
  }
});

test("fails closed when no member-account link exists", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy, accountLinks: [], members, refereeProfiles: profiles, permittedSportKeys,
  });
  assert.equal(result.compatible, false);
});

test("fails closed for cross-tenant account links and never borrows another tenant's member", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy,
    accountLinks: [{ tenantId: "tenant-b", memberId: "member-a", userId: "user-a" }],
    members, refereeProfiles: profiles, permittedSportKeys,
  });
  assert.equal(result.compatible, false);
});

test("fails closed when membership or referee profile is inactive", () => {
  const inactiveMember = [{ ...members[0], status: "suspended" as const }];
  const inactiveProfile = [{ ...profiles[0], profileStatus: "suspended" as const }];
  assert.equal(projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members: inactiveMember, refereeProfiles: profiles, permittedSportKeys,
  }).compatible, false);
  assert.equal(projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members, refereeProfiles: inactiveProfile, permittedSportKeys,
  }).compatible, false);
});

test("fails closed for missing, duplicate or ambiguous member/profile identity", () => {
  assert.equal(projectLegacyVolleyballOfficial({
    legacy, accountLinks: [...links, ...links], members, refereeProfiles: profiles, permittedSportKeys,
  }).compatible, false);
  assert.equal(projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members: [], refereeProfiles: profiles, permittedSportKeys,
  }).compatible, false);
  assert.equal(projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members, refereeProfiles: [...profiles, ...profiles], permittedSportKeys,
  }).compatible, false);
});

test("fails closed when a legacy permitted-sport label has no reviewed catalogue mapping", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy,
    accountLinks: links,
    members,
    refereeProfiles: [{ ...profiles[0], permittedSportLabels: ["والیبال", "نامشخص"] }],
    permittedSportKeys,
  });
  assert.equal(result.compatible, false);
});

test("fails closed for an unknown legacy role instead of projecting it", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy: { ...legacy, officialRole: "unreviewed_role" },
    accountLinks: links, members, refereeProfiles: profiles, permittedSportKeys,
  });
  assert.equal(result.compatible, false);
});

test("fails closed when the referee profile has mapped permissions but not volleyball", () => {
  const result = projectLegacyVolleyballOfficial({
    legacy,
    accountLinks: links,
    members,
    refereeProfiles: [{ ...profiles[0], permittedSportLabels: ["بسکتبال"] }],
    permittedSportKeys: { "بسکتبال": "basketball" },
  });
  assert.equal(result.compatible, false);
});

import { isVolleyballOfficialMembershipRoleAllowed } from "../lib/sports/officials/volleyball-membership.ts";

test("keeps referee roles restricted to referee membership", () => {
  for (const role of ["first_referee", "second_referee", "line_judge"] as const) {
    assert.equal(isVolleyballOfficialMembershipRoleAllowed(role, "referee"), true);
    assert.equal(isVolleyballOfficialMembershipRoleAllowed(role, "staff"), false);
    assert.equal(isVolleyballOfficialMembershipRoleAllowed(role, "member"), false);
  }
});

test("allows staff membership for scorer only, without treating it as referee qualification", () => {
  assert.equal(isVolleyballOfficialMembershipRoleAllowed("scorer", "staff"), true);
  assert.equal(isVolleyballOfficialMembershipRoleAllowed("scorer", "referee"), true);
  assert.equal(isVolleyballOfficialMembershipRoleAllowed("scorer", "member"), false);
  assert.equal(isVolleyballOfficialMembershipRoleAllowed("first_referee", "staff"), false);
});


import { projectLegacyVolleyballScorer } from "../lib/sports/officials/compatibility.ts";

test("projects an active staff scorer without requiring a referee profile", () => {
  const result = projectLegacyVolleyballScorer({
    legacy: { ...legacy, officialRole: "scorer" },
    accountLinks: links,
    members,
    membershipRole: "staff",
  });
  assert.equal(result.compatible, true);
  if (result.compatible) {
    assert.equal(result.assignment.memberId, "member-a");
    assert.equal(result.assignment.roleCode, "scorer");
  }
});

test("allows referee membership for scorer but rejects ordinary member membership", () => {
  assert.equal(projectLegacyVolleyballScorer({
    legacy: { ...legacy, officialRole: "scorer" },
    accountLinks: links,
    members,
    membershipRole: "referee",
  }).compatible, true);
  assert.equal(projectLegacyVolleyballScorer({
    legacy: { ...legacy, officialRole: "scorer" },
    accountLinks: links,
    members,
    membershipRole: "member",
  }).compatible, false);
});

test("fails closed for a scorer with missing or ambiguous account/member identity", () => {
  const scorer = { ...legacy, officialRole: "scorer" };
  assert.equal(projectLegacyVolleyballScorer({
    legacy: scorer, accountLinks: [], members, membershipRole: "staff",
  }).compatible, false);
  assert.equal(projectLegacyVolleyballScorer({
    legacy: scorer, accountLinks: [...links, ...links], members, membershipRole: "staff",
  }).compatible, false);
  assert.equal(projectLegacyVolleyballScorer({
    legacy: scorer, accountLinks: links, members: [], membershipRole: "staff",
  }).compatible, false);
});

test("does not project scorer identity across tenants or when member is inactive", () => {
  const scorer = { ...legacy, officialRole: "scorer" };
  assert.equal(projectLegacyVolleyballScorer({
    legacy: scorer,
    accountLinks: [{ ...links[0], tenantId: "tenant-b" }],
    members,
    membershipRole: "staff",
  }).compatible, false);
  assert.equal(projectLegacyVolleyballScorer({
    legacy: scorer,
    accountLinks: links,
    members: [{ ...members[0], status: "inactive" }],
    membershipRole: "staff",
  }).compatible, false);
});

import { evaluateOfficialEligibility } from "../lib/sports/officials/eligibility.ts";
import { volleyballOfficialPolicy } from "../lib/sports/officials/policies/volleyball.ts";

test("rejects a projected legacy referee when the selected role requires an unverified credential", () => {
  const projection = projectLegacyVolleyballOfficial({
    legacy, accountLinks: links, members, refereeProfiles: profiles, permittedSportKeys,
  });
  assert.equal(projection.compatible, true);
  if (!projection.compatible) return;

  const result = evaluateOfficialEligibility({
    candidate: projection.assignment.candidate,
    unit: {
      tenantId: "tenant-a",
      sportKey: "volleyball",
      startsAt: "2026-12-10T10:00:00.000Z",
      endsAt: "2026-12-10T12:00:00.000Z",
    },
    policy: {
      ...volleyballOfficialPolicy,
      roles: [{
        code: "first_referee",
        label: "داور اول",
        requiredCredentialCodes: ["verified-national-license"],
      }],
    },
    roleCode: "first_referee",
  });

  assert.equal(result.eligible, false);
  if (!result.eligible) {
    assert.equal(result.reasons.some((reason) => reason.includes("verified-national-license")), true);
  }
});
