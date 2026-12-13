import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// athlete reverse-bidding opportunities: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("opportunities");
}

export async function POST() {
  return marketplaceFeatureUnavailable("opportunities");
}
