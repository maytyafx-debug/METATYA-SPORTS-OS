import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// payment-provider escrow orchestration: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("payments");
}

export async function POST() {
  return marketplaceFeatureUnavailable("payments");
}
