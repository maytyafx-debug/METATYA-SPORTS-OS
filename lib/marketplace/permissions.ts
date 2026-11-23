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
export function hasMarketplaceCapability(
  role: string,
  capability: MarketplaceCapability,
): boolean {
  return Object.prototype.hasOwnProperty.call(MARKETPLACE_CAPABILITIES, role)
    && MARKETPLACE_CAPABILITIES[role as MarketplaceRole].includes(capability);
}
