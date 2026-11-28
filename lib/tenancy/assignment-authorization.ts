/**
 * Pure, fail-closed authorization evaluator for assignment-scoped Sports OS actions.
 *
 * This module is deliberately independent of Supabase/Next.js so its policy can
 * be tested without a database. Callers must supply identity and resource facts
 * obtained from the authenticated server session and tenant-scoped DB queries.
 * It does not replace RLS or prove that a supplied assignment came from the DB.
 */
export type SportsTenantRole = "owner" | "admin" | "referee" | "coach" | "staff" | "member";
export type AssignmentScope = "team" | "competition" | "match";
export type SportsOperation =
  | "teams:read"
  | "team_rosters:read"
  | "team_rosters:manage"
  | "competition_entries:read"
  | "competition_entries:manage"
  | "match_rosters:read"
  | "match_rosters:manage"
  | "match_results:read"
  | "match_results:submit"
  | "match_officials:manage";

export interface ScopedAssignment {
  tenantId: string;
  userId: string;
  scope: AssignmentScope;
  scopeId: string;
  assignmentRole: string;
  status: "active" | "ended" | "revoked" | string;
  validFrom: string;
  validUntil: string | null;
}

export interface SportsAuthorizationInput {
  tenantId: string;
  resourceTenantId: string;
  userId: string;
  tenantRole: string;
  tenantMembershipActive: boolean;
  scope: AssignmentScope;
  scopeId: string;
  operation: SportsOperation;
  now?: string;
}

export type AuthorizationDenial =
  | "inactive_membership"
  | "tenant_mismatch"
  | "invalid_identity_or_scope"
  | "assignment_required"
  | "assignment_inactive"
  | "assignment_role_mismatch";

export type AuthorizationDecision =
  | { allowed: true; via: "tenant_admin" | "assignment" }
  | { allowed: false; reason: AuthorizationDenial };

const ADMIN_ROLES = new Set(["owner", "admin"]);

const ROLE_OPERATIONS: Record<string, readonly SportsOperation[]> = {
  head_coach: ["teams:read", "team_rosters:read", "team_rosters:manage"],
  assistant_coach: ["teams:read", "team_rosters:read", "team_rosters:manage"],
  team_manager: ["teams:read", "team_rosters:read", "team_rosters:manage"],
  medical_staff: ["teams:read"],
  analyst: ["teams:read"],
  competition_director: ["competition_entries:read", "competition_entries:manage"],
  technical_delegate: ["competition_entries:read"],
  registrar: ["competition_entries:read", "competition_entries:manage"],
  operations_staff: ["competition_entries:read", "competition_entries:manage"],
  referee: ["match_rosters:read", "match_results:read", "match_results:submit"],
  scorer: ["match_results:read", "match_results:submit"],
};

const ROLE_SCOPES: Record<string, AssignmentScope> = {
  head_coach: "team",
  assistant_coach: "team",
  team_manager: "team",
  medical_staff: "team",
  analyst: "team",
  competition_director: "competition",
  technical_delegate: "competition",
  registrar: "competition",
  operations_staff: "competition",
  referee: "match",
  scorer: "match",
};

const ROLE_TENANT_ROLES: Record<string, readonly string[]> = {
  head_coach: ["coach"],
  assistant_coach: ["coach"],
  team_manager: ["coach", "staff"],
  medical_staff: ["staff"],
  analyst: ["coach", "staff"],
  competition_director: ["staff"],
  technical_delegate: ["staff", "referee"],
  registrar: ["staff"],
  operations_staff: ["staff"],
  referee: ["referee"],
  scorer: ["staff"],
};

function validDate(value: string | null | undefined): number | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isCurrent(assignment: ScopedAssignment, now: number): boolean {
  const from = validDate(assignment.validFrom);
  const until = assignment.validUntil === null ? null : validDate(assignment.validUntil);
  return assignment.status === "active"
    && from !== null
    && from <= now
    && (assignment.validUntil === null || (until !== null && until > now));
}

/**
 * Owner/admin may perform tenant-wide operations only inside the same active
 * tenant. Other roles require a current assignment matching principal, tenant,
 * exact resource scope, scope ID, and operation-specific role permission.
 */
export function authorizeSportsOperation(
  input: SportsAuthorizationInput,
  assignments: readonly ScopedAssignment[],
): AuthorizationDecision {
  if (!input.tenantMembershipActive) return { allowed: false, reason: "inactive_membership" };
  if (input.tenantId !== input.resourceTenantId) return { allowed: false, reason: "tenant_mismatch" };
  if (!input.tenantId || !input.userId || !input.scopeId || !input.tenantRole) {
    return { allowed: false, reason: "invalid_identity_or_scope" };
  }
  if (ADMIN_ROLES.has(input.tenantRole)) return { allowed: true, via: "tenant_admin" };

  const matching = assignments.filter((a) =>
    a.tenantId === input.tenantId
    && a.userId === input.userId
    && a.scope === input.scope
    && a.scopeId === input.scopeId
    && ROLE_SCOPES[a.assignmentRole] === input.scope
    && (ROLE_TENANT_ROLES[a.assignmentRole] ?? []).includes(input.tenantRole),
  );
  if (matching.length === 0) return { allowed: false, reason: "assignment_required" };

  const now = validDate(input.now ?? new Date().toISOString());
  if (now === null) return { allowed: false, reason: "invalid_identity_or_scope" };
  const current = matching.filter((a) => isCurrent(a, now));
  if (current.length === 0) return { allowed: false, reason: "assignment_inactive" };

  if (!current.some((a) => ROLE_OPERATIONS[a.assignmentRole]?.includes(input.operation))) {
    return { allowed: false, reason: "assignment_role_mismatch" };
  }
  return { allowed: true, via: "assignment" };
}
