import { marketplaceFeatureUnavailable } from "@/lib/marketplace/feature-gates";

// athlete reputation and evidence: intentionally gated; see the advanced architecture proposal.
export async function GET() {
  return marketplaceFeatureUnavailable("reputation");
}

export async function POST() {
  return marketplaceFeatureUnavailable("reputation");
}
