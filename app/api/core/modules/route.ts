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

  const { tenantId, moduleKey, enabled } = body as {
    tenantId?: unknown;
    moduleKey?: unknown;
    enabled?: unknown;
  };

  if (
    typeof tenantId !== "string" ||
    typeof moduleKey !== "string" ||
    typeof enabled !== "boolean" ||
    !coreModules.some((module) => module.id === moduleKey)
  ) {
    return NextResponse.json({ error: "شناسه سازمان، ماژول یا وضعیت معتبر نیست." }, { status: 400 });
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
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان مجاز به تغییر وضعیت ماژول است." }, { status: 403 });
  }

  // The existing production schema uses updated_by (not enabled_by).
  // Keep the insert audit field populated so its current INSERT RLS policy passes.
  const { error: seedError } = await supabase
    .from("sports_tenant_modules")
    .upsert(
      { tenant_id: tenantId, module_key: moduleKey, enabled: false, updated_by: user.id },
      { onConflict: "tenant_id,module_key", ignoreDuplicates: true },
    );

  if (seedError) {
    return NextResponse.json(
      { error: "ایجاد تنظیم اولیه ماژول انجام نشد.", code: seedError.code },
      { status: seedError.code === "42501" ? 403 : 500 },
    );
  }

  const { data, error } = await supabase
    .from("sports_tenant_modules")
    .update({ enabled, updated_by: user.id })
    .eq("tenant_id", tenantId)
    .eq("module_key", moduleKey)
    .select("tenant_id,module_key,enabled,updated_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "ذخیره وضعیت ماژول انجام نشد.", code: error.code },
      { status: error.code === "42501" ? 403 : 500 },
    );
  }

  return NextResponse.json({ module: data }, { status: 200 });
}
