import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { coreModules } from "@/lib/sports-os/core-registry";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "احراز هویت لازم است." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "درخواست JSON معتبر نیست." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }

  const { tenantId, capabilityKey, enabled } = body as {
    tenantId?: unknown; capabilityKey?: unknown; enabled?: unknown;
  };
  if (
    typeof tenantId !== "string" ||
    typeof capabilityKey !== "string" ||
    typeof enabled !== "boolean" ||
    !coreModules.some((capability) => capability.id === capabilityKey)
  ) {
    return NextResponse.json({ error: "شناسه سازمان، قابلیت یا وضعیت معتبر نیست." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("sports_tenant_memberships")
    .select("role")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (membershipError) {
    return NextResponse.json({ error: "بررسی دسترسی سازمان ناموفق بود." }, { status: 500 });
  }
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان مجاز به تغییر قابلیت‌ها است." }, { status: 403 });
  }

  const { error: seedError } = await supabase
    .from("sports_tenant_core_capabilities")
    .upsert(
      { tenant_id: tenantId, capability_key: capabilityKey, enabled: false, updated_by: user.id },
      { onConflict: "tenant_id,capability_key", ignoreDuplicates: true },
    );
  if (seedError) {
    return NextResponse.json(
      { error: "ایجاد تنظیم اولیه قابلیت ناموفق بود.", code: seedError.code },
      { status: seedError.code === "42501" ? 403 : 500 },
    );
  }

  const { data, error } = await supabase
    .from("sports_tenant_core_capabilities")
    .update({ enabled, updated_by: user.id })
    .eq("tenant_id", tenantId)
    .eq("capability_key", capabilityKey)
    .select("tenant_id,capability_key,enabled,updated_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "ذخیره وضعیت قابلیت ناموفق بود.", code: error.code },
      { status: error.code === "42501" ? 403 : 500 },
    );
  }
  return NextResponse.json({ capability: data }, { status: 200 });
}
