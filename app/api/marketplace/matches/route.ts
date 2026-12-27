import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// AI matchmaking recommendations: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("matches");
}

export async function POST() {
  return marketplaceFeatureUnavailable("matches");
}
