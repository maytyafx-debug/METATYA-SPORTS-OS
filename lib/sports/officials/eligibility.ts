import type {
  EligibilityResult,
  OfficialCandidate,
  OfficialUnit,
  SportOfficialPolicy,
  UnitAssignment,
} from "./types.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function evaluateOfficialEligibility(input: Readonly<{
  candidate: OfficialCandidate;
  unit: OfficialUnit;
  policy: SportOfficialPolicy;
  roleCode: string;
}>): EligibilityResult {
  const { candidate, unit, policy, roleCode } = input;
  const reasons: string[] = [];
  const role = policy.roles.find((item) => item.code === roleCode);

  if (!role) reasons.push("سمت انتخاب‌شده در سیاست این رشته تعریف نشده است.");
  if (candidate.tenantId !== unit.tenantId) reasons.push("داور و واحد مسابقه متعلق به یک سازمان نیستند.");
  if (unit.sportKey !== policy.sportKey) reasons.push("سیاست انتخاب‌شده متعلق به رشته این مسابقه نیست.");
  if (candidate.profileStatus !== "active") reasons.push("پرونده داوری فعال نیست.");
  if (candidate.memberStatus !== "active") reasons.push("عضویت فرد در سازمان فعال نیست.");

  if (policy.requirePermittedSport && !candidate.permittedSportKeys.includes(unit.sportKey)) {
    reasons.push("رشته مسابقه در مجوزهای ثبت‌شده داور وجود ندارد.");
  }

  if (role?.minGradeRank !== undefined) {
    const gradeRank = candidate.gradeCode ? policy.gradeRanks[candidate.gradeCode] : undefined;
    if (gradeRank === undefined || gradeRank < role.minGradeRank) {
      reasons.push("درجه داوری برای این سمت کافی یا قابل‌تأیید نیست.");
    }
  }

  if (role?.requiresCurrentCard) {
    if (!candidate.cardValidUntil || !isValidIsoDate(candidate.cardValidUntil)) {
      reasons.push("تاریخ اعتبار کارت داوری ثبت نشده یا معتبر نیست.");
    } else {
      const appointmentDate = new Date(unit.startsAt);
      if (Number.isNaN(appointmentDate.valueOf()) || candidate.cardValidUntil < appointmentDate.toISOString().slice(0, 10)) {
        reasons.push("اعتبار کارت داوری تا تاریخ مسابقه کافی نیست.");
      }
    }
  }

  for (const credential of role?.requiredCredentialCodes ?? []) {
    if (!candidate.credentialCodes.includes(credential)) {
      reasons.push(`مدرک یا گواهی الزامی «${credential}» در پرونده داور ثبت نشده است.`);
    }
  }

  return reasons.length ? { eligible: false, reasons } : { eligible: true };
}

export function validateUnitRoleComposition(
  policy: SportOfficialPolicy,
  assignments: readonly UnitAssignment[],
): EligibilityResult {
  const reasons: string[] = [];
  const roleCodes = new Set(policy.roles.map((role) => role.code));

  const seenMemberRoles = new Set<string>();
  for (const assignment of assignments) {
    if (!roleCodes.has(assignment.roleCode)) {
      reasons.push("یکی از سمت‌های انتساب‌یافته در سیاست رشته تعریف نشده است.");
    }
    const memberRoleKey = JSON.stringify([assignment.memberId, assignment.roleCode]);
    if (seenMemberRoles.has(memberRoleKey)) {
      reasons.push("یک فرد نمی‌تواند یک سمت را بیش از یک‌بار در همین واحد مسابقه دریافت کند.");
    }
    seenMemberRoles.add(memberRoleKey);
  }

  for (const role of policy.roles) {
    const count = assignments.filter((item) => item.roleCode === role.code).length;
    if (role.minAssignments !== undefined && count < role.minAssignments) {
      reasons.push(`تعداد افراد سمت «${role.label}» کمتر از حد مجاز است.`);
    }
    if (role.maxAssignments !== undefined && count > role.maxAssignments) {
      reasons.push(`تعداد افراد سمت «${role.label}» بیشتر از حد مجاز است.`);
    }
  }

  for (const [firstRole, secondRole] of policy.incompatibleRolePairs ?? []) {
    const first = assignments.filter((item) => item.roleCode === firstRole);
    const second = assignments.filter((item) => item.roleCode === secondRole);
    if (first.some((a) => second.some((b) => a.memberId === b.memberId))) {
      reasons.push("یک فرد نمی‌تواند هم‌زمان دو سمت ناسازگار را در همین واحد برعهده بگیرد.");
    }
  }

  return reasons.length ? { eligible: false, reasons } : { eligible: true };
}

export function hasOfficialScheduleConflict(input: Readonly<{
  memberId: string;
  unit: OfficialUnit;
  existing: readonly Readonly<{
    memberId: string;
    tenantId: string;
    startsAt: string;
    endsAt: string;
    status: "proposed" | "assigned" | "accepted" | "declined" | "replaced" | "cancelled";
  }>[];
}>): boolean {
  const start = Date.parse(input.unit.startsAt);
  const end = Date.parse(input.unit.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return true;

  return input.existing.some((item) => {
    if (item.memberId !== input.memberId || item.tenantId !== input.unit.tenantId) return false;
    if (item.status !== "assigned" && item.status !== "accepted") return false;
    const otherStart = Date.parse(item.startsAt);
    const otherEnd = Date.parse(item.endsAt);
    if (!Number.isFinite(otherStart) || !Number.isFinite(otherEnd) || otherEnd <= otherStart) return true;
    return start < otherEnd && otherStart < end;
  });
}
