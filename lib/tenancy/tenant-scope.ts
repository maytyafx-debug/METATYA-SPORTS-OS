// Default organization scope for specific manager accounts.
// Keys are lowercase login emails; values are the tenant slug that account should work in.
export const DEFAULT_TENANT_SLUG_BY_EMAIL: Readonly<Record<string, string>> = {
  "maytyafx@gmail.com": "ilam-shooting",
};

type ScopedMembership = { sports_tenants?: { slug: string } | null };

// Returns only the memberships that match the account's default organization.
// Accounts without a default keep all their memberships.
export function scopeMembershipsForUser<T extends ScopedMembership>(
  email: string | null | undefined,
  rows: T[],
): T[] {
  const key = (email ?? "").trim().toLowerCase();
  const slug = DEFAULT_TENANT_SLUG_BY_EMAIL[key];
  if (!slug) return rows;
  return rows.filter((row) => row.sports_tenants?.slug === slug);
}
