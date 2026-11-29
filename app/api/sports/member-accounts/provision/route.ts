import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند دعوت حساب ورزشکار را آغاز کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات دعوت معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = input.member_id;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";

  // Passwords and caller-asserted email ownership are deliberately not accepted.
  if (typeof memberId !== "string" || !UUID.test(memberId) || !EMAIL.test(email) || email.length > 254) {
    return NextResponse.json({ error: "شناسه پرونده یا ایمیل معتبر نیست." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "سرویس امن دعوت حساب روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,full_name").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده ورزشکار ناموفق بود." }, { status: 500, headers: noStore });
  if (!member) return NextResponse.json({ error: "پرونده در این سازمان پیدا نشد." }, { status: 404, headers: noStore });

  // Do not silently bind an existing identity by email. Existing accounts use
  // the separately authorized account-linking flow.
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: {
      sports_os_invited: true,
      provisioned_tenant_id: context.tenantId,
      provisioned_member_id: memberId,
      invited_by: context.user.id,
    },
  });
  if (inviteError || !invited.user) {
    const duplicate = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json({
      error: duplicate
        ? "این ایمیل از قبل حساب دارد؛ از مسیر اتصال حساب موجود استفاده کنید."
        : "ارسال دعوت‌نامه ناموفق بود. وضعیت ایمیل را بررسی کرده و دوباره تلاش کنید.",
    }, { status: duplicate ? 409 : 502, headers: noStore });
  }

  const userId = invited.user.id;
  const { data: existingMembership, error: membershipReadError } = await admin.from("sports_tenant_memberships")
    .select("id,role,status").eq("tenant_id", context.tenantId).eq("user_id", userId).maybeSingle();
  if (membershipReadError) {
    return NextResponse.json({ user_id: userId, state: "needs_review", error: "دعوت ارسال شد اما بررسی عضویت ناموفق بود؛ از ارسال دعوت تکراری خودداری و وضعیت را بررسی کنید." }, { status: 202, headers: noStore });
  }

  if (existingMembership && (existingMembership.role !== "member" || !["invited", "active"].includes(existingMembership.status))) {
    return NextResponse.json({ user_id: userId, state: "needs_review", error: "برای این حساب عضویت قبلی با وضعیت غیرقابل‌تغییر وجود دارد؛ فعال‌سازی خودکار انجام نشد." }, { status: 409, headers: noStore });
  }

  if (!existingMembership) {
    const { error } = await admin.from("sports_tenant_memberships").insert({
      tenant_id: context.tenantId, user_id: userId, role: "member", status: "invited",
    });
    if (error) {
      return NextResponse.json({ user_id: userId, state: "needs_review", error: "دعوت ارسال شد اما ثبت عضویت انجام نشد؛ حساب حذف نشده و نیازمند بررسی مدیریتی است." }, { status: 202, headers: noStore });
    }
  }

  const { data: existingLink, error: linkReadError } = await admin.from("sports_member_accounts")
    .select("id,member_id,user_id").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (linkReadError) {
    return NextResponse.json({ user_id: userId, state: "needs_review", error: "دعوت و عضویت ثبت شد اما بررسی اتصال پرونده ناموفق بود." }, { status: 202, headers: noStore });
  }
  if (existingLink && existingLink.user_id !== userId) {
    return NextResponse.json({ user_id: userId, state: "needs_review", error: "این پرونده قبلاً به حساب دیگری متصل شده است." }, { status: 409, headers: noStore });
  }
  if (!existingLink) {
    const { error } = await admin.from("sports_member_accounts").insert({
      tenant_id: context.tenantId, member_id: memberId, user_id: userId, linked_by: context.user.id,
    });
    if (error) {
      return NextResponse.json({ user_id: userId, state: "needs_review", error: "دعوت و عضویت ثبت شد اما اتصال پرونده ناموفق بود؛ حذف جبرانی حساب انجام نشد." }, { status: 202, headers: noStore });
    }
  }

  return NextResponse.json({
    user_id: userId,
    state: "invited",
    message: "دعوت‌نامه تأیید ایمیل ارسال شد. عضویت در وضعیت دعوت باقی می‌ماند و تا پذیرش دعوت، دسترسی فعال نخواهد شد.",
  }, { status: 201, headers: noStore });
}
