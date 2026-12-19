import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const reviewStatuses = new Set(["under_review", "needs_info", "approved", "rejected", "closed"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه بررسی درخواست‌های عمومی را دارد." }, { status: 403, headers: noStore });
  }

  const { data, error } = await context.supabase
    .from("sports_public_inquiries")
    .select("id,applicant_name,sport_type,city,contact_phone,is_minor,guardian_name,guardian_phone,status,review_note,created_member_id,created_at,reviewed_at")
    .eq("tenant_id", context.tenantId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: "دریافت درخواست‌ها ناموفق بود." }, { status: 500, headers: noStore });
  const memberIds = [...new Set((data ?? []).map((item) => item.created_member_id).filter((id): id is string => typeof id === "string"))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members")
      .select("id,status,identity_review_status,membership_activated_at")
      .eq("tenant_id", context.tenantId).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "دریافت وضعیت پرونده‌های ایجادشده ناموفق بود." }, { status: 500, headers: noStore });
  const memberState = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    inquiries: (data ?? []).map((item) => {
      const member = item.created_member_id ? memberState.get(item.created_member_id) : null;
      return {
        ...item,
        created_member_status: member?.status ?? null,
        identity_review_status: member?.identity_review_status ?? null,
        membership_activated_at: member?.membership_activated_at ?? null,
      };
    }),
  }, { headers: noStore });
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
    typeof input.id !== "string" || !UUID.test(input.id) ||
    typeof input.status !== "string" || !reviewStatuses.has(input.status) ||
    (input.note !== undefined && input.note !== null && typeof input.note !== "string")
  ) {
    return NextResponse.json({ error: "شناسه، وضعیت یا توضیح انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }

  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 1000) {
    return NextResponse.json({ error: "توضیح بررسی نباید بیش از ۱۰۰۰ نویسه باشد." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.rpc("review_sports_public_inquiry", {
    p_inquiry_id: input.id,
    p_tenant_id: context.tenantId,
    p_status: input.status,
    p_note: note || null,
  });

  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: status === 404 ? "درخواست در سازمان فعال پیدا نشد." : "ثبت تصمیم مدیر انجام نشد؛ وضعیت درخواست را بررسی کنید." }, { status, headers: noStore });
  }

  return NextResponse.json({ decision: data }, { headers: noStore });
}
