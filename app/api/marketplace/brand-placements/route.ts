import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// contract-bound sponsor logo placements: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("brand-placements");
}

export async function POST() {
  return marketplaceFeatureUnavailable("brand-placements");
}
