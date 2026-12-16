import type { OfficialCandidate } from "./types.ts";

export type LegacyVolleyballOfficial = Readonly<{
  tenantId: string;
  userId: string;
  officialRole: string;
  status: "assigned" | "accepted" | "declined" | "replaced";
}>;

export type MemberAccountLink = Readonly<{
  tenantId: string;
  memberId: string;
  userId: string;
}>;

export type RefereeProfileRecord = Readonly<{
  tenantId: string;
  memberId: string;
  profileStatus: OfficialCandidate["profileStatus"];
  gradeCode: string | null;
  permittedSportLabels: readonly string[];
  cardValidUntil: string | null;
}>;

export type MemberRecord = Readonly<{
  tenantId: string;
  memberId: string;
  status: OfficialCandidate["memberStatus"];
}>;

export type VolleyballCompatibilityResult =
  | Readonly<{
      compatible: true;
      assignment: Readonly<{
        tenantId: string;
        memberId: string;
        userId: string;
        roleCode: string;
        status: LegacyVolleyballOfficial["status"];
        candidate: OfficialCandidate;
      }>;
    }>
  | Readonly<{ compatible: false; reason: string }>;

/**
 * Projects the legacy volleyball assignment (user_id) onto the canonical,
 * member-first referee identity. This is read-only: it never writes either store.
 *
 * permittedSportKeys must be an explicit mapping built from reviewed catalogue
 * aliases. Unknown legacy labels fail closed; display text is never authorization.
 */
export function projectLegacyVolleyballOfficial(input: Readonly<{
  legacy: LegacyVolleyballOfficial;
  accountLinks: readonly MemberAccountLink[];
  members: readonly MemberRecord[];
  refereeProfiles: readonly RefereeProfileRecord[];
  permittedSportKeys: Readonly<Record<string, string>>;
}>): VolleyballCompatibilityResult {
  const { legacy } = input;
  const supportedRoles = new Set(["first_referee", "second_referee", "scorer", "line_judge"]);
  const supportedStatuses = new Set(["assigned", "accepted", "declined", "replaced"]);
  if (!supportedRoles.has(legacy.officialRole)) {
    return { compatible: false, reason: "سمت ثبت‌شده در جدول قدیمی والیبال شناخته‌شده نیست." };
  }
  if (!supportedStatuses.has(legacy.status)) {
    return { compatible: false, reason: "وضعیت انتساب قدیمی والیبال شناخته‌شده نیست." };
  }

  const accountMatches = input.accountLinks.filter(
    (link) => link.tenantId === legacy.tenantId && link.userId === legacy.userId,
  );
  if (accountMatches.length !== 1) {
    return { compatible: false, reason: accountMatches.length === 0
      ? "حساب داور به عضویت ورزشی متصل نیست."
      : "اتصال حساب داور مبهم است." };
  }

  const link = accountMatches[0];
  const memberMatches = input.members.filter(
    (member) => member.tenantId === legacy.tenantId && member.memberId === link.memberId,
  );
  if (memberMatches.length !== 1 || memberMatches[0].status !== "active") {
    return { compatible: false, reason: "عضویت داور در همان سازمان فعال و یکتا نیست." };
  }

  const profileMatches = input.refereeProfiles.filter(
    (profile) => profile.tenantId === legacy.tenantId && profile.memberId === link.memberId,
  );
  if (profileMatches.length !== 1 || profileMatches[0].profileStatus !== "active") {
    return { compatible: false, reason: "پرونده داوری فعال و یکتا در همان سازمان یافت نشد." };
  }

  const profile = profileMatches[0];
  const sportKeys = new Set<string>();
  for (const label of profile.permittedSportLabels) {
    const canonicalKey = input.permittedSportKeys[label];
    if (!canonicalKey) {
      return { compatible: false, reason: "یکی از مجوزهای رشته‌ای قدیمی نگاشت مرجع و تأییدشده ندارد." };
    }
    sportKeys.add(canonicalKey);
  }
  if (!sportKeys.has("volleyball")) {
    return { compatible: false, reason: "پرونده داوری مجوز رشته والیبال را ندارد." };
  }

  return {
    compatible: true,
    assignment: {
      tenantId: legacy.tenantId,
      memberId: link.memberId,
      userId: legacy.userId,
      roleCode: legacy.officialRole,
      status: legacy.status,
      candidate: {
        tenantId: legacy.tenantId,
        memberId: link.memberId,
        profileStatus: profile.profileStatus,
        memberStatus: memberMatches[0].status,
        gradeCode: profile.gradeCode,
        permittedSportKeys: [...sportKeys],
        cardValidUntil: profile.cardValidUntil,
        // No credential column/source is verified in the live schema; keep empty so
        // any policy requiring credentials fails closed until a real source is wired.
        credentialCodes: [],
      },
    },
  };
}


export type VolleyballScorerProjectionResult =
  | Readonly<{
      compatible: true;
      assignment: Readonly<{
        tenantId: string;
        memberId: string;
        userId: string;
        roleCode: "scorer";
        status: LegacyVolleyballOfficial["status"];
      }>;
    }>
  | Readonly<{ compatible: false; reason: string }>;

/**
 * Projects a legacy scorer without imposing referee-profile credentials.
 * Scorer authorization is based on the existing active member/account link
 * and the separately verified active tenant-membership role.
 */
export function projectLegacyVolleyballScorer(input: Readonly<{
  legacy: LegacyVolleyballOfficial;
  accountLinks: readonly MemberAccountLink[];
  members: readonly MemberRecord[];
  membershipRole: string;
}>): VolleyballScorerProjectionResult {
  const { legacy } = input;
  if (legacy.officialRole !== "scorer") {
    return { compatible: false, reason: "این انتساب ثبت‌کننده نیست." };
  }
  if (!["assigned", "accepted", "declined", "replaced"].includes(legacy.status)) {
    return { compatible: false, reason: "وضعیت انتساب ثبت‌کننده شناخته‌شده نیست." };
  }
  if (input.membershipRole !== "staff" && input.membershipRole !== "referee") {
    return { compatible: false, reason: "نقش عضویت برای ثبت‌کننده مجاز نیست." };
  }

  const accountMatches = input.accountLinks.filter(
    (link) => link.tenantId === legacy.tenantId && link.userId === legacy.userId,
  );
  if (accountMatches.length !== 1) {
    return { compatible: false, reason: "اتصال حساب ثبت‌کننده به عضو یکتا نیست." };
  }

  const link = accountMatches[0];
  const memberMatches = input.members.filter(
    (member) => member.tenantId === legacy.tenantId && member.memberId === link.memberId,
  );
  if (memberMatches.length !== 1 || memberMatches[0].status !== "active") {
    return { compatible: false, reason: "عضویت ثبت‌کننده در همان سازمان فعال و یکتا نیست." };
  }

  return {
    compatible: true,
    assignment: {
      tenantId: legacy.tenantId,
      memberId: link.memberId,
      userId: legacy.userId,
      roleCode: "scorer",
      status: legacy.status,
    },
  };
}
