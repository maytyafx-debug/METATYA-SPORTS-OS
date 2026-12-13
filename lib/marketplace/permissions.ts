export type MarketplaceRole = "public_athlete" | "sponsor";
export type MarketplaceCapability =
  | "marketplace:profile:create"
  | "marketplace:profile:update"
  | "marketplace:profile:publish"
  | "marketplace:athletes:discover"
  | "marketplace:sponsor:register"
  | "marketplace:sponsorship:request"
  | "marketplace:contracts:read";

const MARKETPLACE_CAPABILITIES: Record<MarketplaceRole, readonly MarketplaceCapability[]> = {
  public_athlete: [
    "marketplace:profile:create",
    "marketplace:profile:update",
    "marketplace:profile:publish",
    "marketplace:contracts:read",
  ],
  sponsor: [
    "marketplace:athletes:discover",
    "marketplace:sponsor:register",
    "marketplace:sponsorship:request",
    "marketplace:contracts:read",
  ],
};

/**
 * Marketplace roles are global product roles, not tenant memberships.
 * They must never be inserted into sports_tenant_memberships or inferred from
 * user-editable Supabase user_metadata. A role is activated by the server-side
 * profile relation and its database policies.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Resolve product roles from server-owned profile rows, never from user_metadata.
 * Tenant roles remain a separate authorization domain.
 */
export async function resolveMarketplaceRoles(
  supabase: SupabaseClient,
  userId: string,
): Promise<MarketplaceRole[]> {
  const [athleteResult, sponsorResult] = await Promise.all([
    supabase.from("sports_market_athletes").select("id").eq("user_id", userId).maybeSingle(),
    supabase.from("sports_market_sponsors").select("id,verification_status").eq("user_id", userId).maybeSingle(),
  ]);
  const roles: MarketplaceRole[] = [];
  if (!athleteResult.error && athleteResult.data) roles.push("public_athlete");
  if (!sponsorResult.error && sponsorResult.data?.verification_status === "verified") roles.push("sponsor");
  return roles;
}

export function hasMarketplaceCapability(
  role: string,
  capability: MarketplaceCapability,
): boolean {
  return Object.prototype.hasOwnProperty.call(MARKETPLACE_CAPABILITIES, role)
    && MARKETPLACE_CAPABILITIES[role as MarketplaceRole].includes(capability);
}
