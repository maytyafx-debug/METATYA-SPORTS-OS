import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canManageContent } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageContent(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه انتشار یا لغو انتشار را دارد." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  if (
    (input.type !== "event" && input.type !== "result") ||
    typeof input.id !== "string" || !UUID.test(input.id) ||
    typeof input.publish !== "boolean"
  ) {
    return NextResponse.json({ error: "نوع محتوا، شناسه یا فرمان انتشار معتبر نیست." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); } catch { return NextResponse.json({ error: "سرویس امن انتشار روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore }); }
  const table = input.type === "event" ? "sports_events" : "sports_results";
  const update = input.publish
    ? { is_public: true, published_at: new Date().toISOString(), published_by: context.user.id }
    : { is_public: false, published_at: null, published_by: null };

  const { data, error } = await admin
    .from(table)
    .update(update)
    .eq("id", input.id)
    .eq("tenant_id", context.tenantId)
    .select("id,is_public,published_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "محتوا در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ publication: data }, { headers: noStore });
}
