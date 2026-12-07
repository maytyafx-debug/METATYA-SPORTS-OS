export type VolleyballLegacyOfficialRole = "first_referee" | "second_referee" | "scorer" | "line_judge";
export type TenantMembershipRole = "owner" | "admin" | "member" | "referee" | "coach" | "staff";

/**
 * Preserves the existing volleyball API's role boundary:
 * referee membership is required for referee roles; active staff membership
 * is additionally allowed for scorer. This checks membership role only,
 * never referee credentials or sport eligibility.
 */
export function isVolleyballOfficialMembershipRoleAllowed(
  officialRole: VolleyballLegacyOfficialRole,
  membershipRole: TenantMembershipRole,
): boolean {
  if (officialRole === "scorer") {
    return membershipRole === "referee" || membershipRole === "staff";
  }
  return membershipRole === "referee";
}
