import { NextResponse } from "next/server";

// Central capability settings have moved to /api/core/capabilities.
// This endpoint is retired to prevent writes into the sport-specific registry.
export async function PATCH() {
  return NextResponse.json(
    { error: "این مسیر بازنشسته شده است؛ از /api/core/capabilities استفاده کنید." },
    { status: 410 },
  );
}
