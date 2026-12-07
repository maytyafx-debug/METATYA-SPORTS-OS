export type OfficialRolePolicy = Readonly<{
  code: string;
  label: string;
  minGradeRank?: number;
  requiredCredentialCodes?: readonly string[];
  requiresCurrentCard?: boolean;
  minAssignments?: number;
  maxAssignments?: number;
}>;

export type SportOfficialPolicy = Readonly<{
  sportKey: string;
  version: number;
  roles: readonly OfficialRolePolicy[];
  gradeRanks: Readonly<Record<string, number>>;
  incompatibleRolePairs?: readonly (readonly [string, string])[];
  requirePermittedSport: boolean;
}>;

export type OfficialCandidate = Readonly<{
  tenantId: string;
  memberId: string;
  profileStatus: "pending" | "active" | "inactive" | "suspended" | "expired";
  memberStatus: "active" | "inactive" | "suspended" | "archived";
  gradeCode: string | null;
  permittedSportKeys: readonly string[];
  cardValidUntil: string | null;
  credentialCodes: readonly string[];
}>;

export type OfficialUnit = Readonly<{
  tenantId: string;
  sportKey: string;
  startsAt: string;
  endsAt: string;
}>;

export type UnitAssignment = Readonly<{
  memberId: string;
  roleCode: string;
}>;

export type EligibilityResult =
  | Readonly<{ eligible: true }>
  | Readonly<{ eligible: false; reasons: readonly string[] }>;
