import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const reviewStatuses = new Set(["under_review", "approved", "rejected", "closed"]);

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه بررسی درخواست‌های عمومی را دارد." }, { status: 403, headers: noStore });
  }

  const { data, error } = await context.supabase
    .from("sports_public_inquiries")
    .select("id,applicant_name,sport_type,city,contact_phone,is_minor,guardian_name,guardian_phone,status,created_at")
    .eq("tenant_id", context.tenantId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: "دریافت درخواست‌ها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ inquiries: data ?? [] }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه تغییر وضعیت درخواست‌ها را دارد." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  if (
    typeof input.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id) ||
    typeof input.status !== "string" ||
    !reviewStatuses.has(input.status)
  ) {
    return NextResponse.json({ error: "شناسه یا وضعیت انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase
    .from("sports_public_inquiries")
    .update({
      status: input.status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: context.user.id,
    })
    .eq("id", input.id)
    .eq("tenant_id", context.tenantId)
    .select("id,status,reviewed_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "به‌روزرسانی وضعیت درخواست انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "درخواست در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ inquiry: data }, { headers: noStore });
}
