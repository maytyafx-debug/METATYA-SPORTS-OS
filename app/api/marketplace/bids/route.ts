import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// sponsor bids: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("bids");
}

export async function POST() {
  return marketplaceFeatureUnavailable("bids");
}
