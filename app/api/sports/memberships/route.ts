import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = ["admin", "referee", "coach", "staff", "member"] as const;
type ManagedRole = (typeof ROLES)[number];

function isManagedRole(value: unknown): value is ManagedRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "owner") {
    return NextResponse.json({ error: "فقط مالک سازمان به مدیریت نقش اعضا دسترسی دارد." }, { status: 403, headers: noStore });
  }

  const [{ data: memberships, error }, { data: audit, error: auditError }] = await Promise.all([
    context.supabase.from("sports_tenant_memberships")
      .select("id,user_id,role,status,created_at")
      .eq("tenant_id", context.tenantId)
      .order("created_at", { ascending: true })
      .limit(500),
    context.supabase.from("sports_tenant_membership_audit")
      .select("id,target_user_id,actor_user_id,action,old_role,new_role,old_status,new_status,created_at")
      .eq("tenant_id", context.tenantId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (error) return NextResponse.json({ error: "دریافت اعضای سازمان ناموفق بود." }, { status: 503, headers: noStore });
  if (auditError) return NextResponse.json({ error: "دریافت سوابق تغییر دسترسی ناموفق بود." }, { status: 503, headers: noStore });

  return NextResponse.json({ memberships: memberships ?? [], audit: audit ?? [] }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "owner") {
    return NextResponse.json({ error: "فقط مالک سازمان اجازه تغییر نقش یا وضعیت عضویت را دارد." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const membershipId = input.membership_id;
  if (typeof membershipId !== "string" || !UUID.test(membershipId)) {
    return NextResponse.json({ error: "شناسه عضویت معتبر نیست." }, { status: 400, headers: noStore });
  }

  const hasRole = Object.prototype.hasOwnProperty.call(input, "role");
  const hasStatus = Object.prototype.hasOwnProperty.call(input, "status");
  if (!hasRole && !hasStatus) {
    return NextResponse.json({ error: "تغییری برای ذخیره ارسال نشده است." }, { status: 400, headers: noStore });
  }
  if (hasRole && hasStatus) {
    return NextResponse.json({ error: "در هر درخواست فقط یک نوع تغییر مجاز است." }, { status: 400, headers: noStore });
  }
  if (hasRole && !isManagedRole(input.role)) {
    return NextResponse.json({ error: "نقش انتخاب‌شده مجاز نیست؛ واگذاری مالکیت از این بخش انجام نمی‌شود." }, { status: 400, headers: noStore });
  }
  if (hasStatus && !["active", "suspended"].includes(String(input.status))) {
    return NextResponse.json({ error: "فقط تعلیق یا بازگردانی عضویت فعال مجاز است." }, { status: 400, headers: noStore });
  }

  const { data: current, error: readError } = await context.supabase
    .from("sports_tenant_memberships")
    .select("id,user_id,role,status")
    .eq("id", membershipId)
    .eq("tenant_id", context.tenantId)
    .maybeSingle();

  if (readError) return NextResponse.json({ error: "بررسی عضویت ناموفق بود." }, { status: 503, headers: noStore });
  if (!current) return NextResponse.json({ error: "عضویت در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  if (current.role === "owner") {
    return NextResponse.json({ error: "تغییر یا تعلیق حساب مالک از این بخش مجاز نیست." }, { status: 409, headers: noStore });
  }
  if (current.user_id === context.user.id) {
    return NextResponse.json({ error: "برای جلوگیری از قطع دسترسی خودتان، تغییر عضویت حساب فعلی مجاز نیست." }, { status: 409, headers: noStore });
  }
  if (current.status !== "active" && current.status !== "suspended") {
    return NextResponse.json({ error: "عضویت دعوت‌شده یا لغوشده از این بخش قابل فعال‌سازی نیست." }, { status: 409, headers: noStore });
  }

  const updates: Record<string, string> = {};
  if (hasRole && input.role !== current.role) updates.role = input.role as ManagedRole;
  if (hasStatus && input.status !== current.status) updates.status = input.status as "active" | "suspended";
  if (!Object.keys(updates).length) {
    return NextResponse.json({ membership: current, unchanged: true }, { headers: noStore });
  }

  const { data: updated, error: updateError } = await context.supabase
    .from("sports_tenant_memberships")
    .update(updates)
    .eq("id", membershipId)
    .eq("tenant_id", context.tenantId)
    .eq("user_id", current.user_id)
    .neq("role", "owner")
    .select("id,user_id,role,status,created_at")
    .maybeSingle();

  if (updateError) return NextResponse.json({ error: "تغییر ذخیره نشد؛ دسترسی‌ها و محدودیت‌های مالکیت حفظ شدند." }, { status: 403, headers: noStore });
  if (!updated) return NextResponse.json({ error: "عضویت تغییر کرده یا دیگر در دسترس نیست؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: noStore });

  return NextResponse.json({ membership: updated }, { headers: noStore });
}
