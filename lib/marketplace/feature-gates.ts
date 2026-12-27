import { NextResponse } from "next/server";

/**
 * Advanced Marketplace endpoints remain intentionally gated until their
 * additive schema proposal has approved RLS, integration tests and provider
 * configuration. This prevents accidental partial activation.
 */
export function marketplaceFeatureUnavailable(feature: string) {
  return NextResponse.json(
    {
      error: "این قابلیت هنوز فعال نشده است.",
      feature,
      status: "design_only",
      required: [
        "approved database schema and table-specific RLS policies",
        "isolated integration tests",
        "server-side authorization and audit workflow",
        "owner approval for production activation",
      ],
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
