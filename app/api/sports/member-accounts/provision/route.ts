import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند دعوت حساب ورزشکار را ارسال کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات دعوت معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = input.member_id;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (typeof memberId !== "string" || !UUID.test(memberId) || !EMAIL.test(email) || email.length > 254) {
    return NextResponse.json({ error: "پرونده و ایمیل معتبر الزامی است." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "ارسال دعوت فعلاً فعال نیست؛ پیکربندی امن سرویس مدیریت حساب روی سرور انجام نشده است." }, { status: 503, headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,status").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده ورزشکار ناموفق بود." }, { status: 500, headers: noStore });
  if (!member || member.status === "suspended") {
    return NextResponse.json({ error: "پرونده معتبر و قابل‌دعوت در این سازمان پیدا نشد." }, { status: 404, headers: noStore });
  }

  const { data: existingLink, error: existingLinkError } = await admin.from("sports_member_accounts")
    .select("id").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (existingLinkError) return NextResponse.json({ error: "بررسی اتصال قبلی پرونده ناموفق بود." }, { status: 503, headers: noStore });
  if (existingLink) return NextResponse.json({ error: "این پرونده قبلاً به یک حساب کاربری متصل شده است." }, { status: 409, headers: noStore });

  const redirectUrl = new URL("/portal/accept-invitation", process.env.NEXT_PUBLIC_SITE_URL?.trim() || request.nextUrl.origin);
  redirectUrl.searchParams.set("tenant", context.tenantId);
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: {
      sports_os_invited: true,
      invited_tenant_id: context.tenantId,
      invited_member_id: memberId,
    },
    redirectTo: redirectUrl.toString(),
  });
  if (inviteError || !invited.user) {
    const duplicate = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json({
      error: duplicate
        ? "این ایمیل از قبل حساب دارد یا دعوت فعالی برای آن ثبت شده است؛ از مسیر اتصال حساب موجود استفاده کنید."
        : "ارسال دعوت‌نامه ناموفق بود؛ تنظیمات ایمیل و نشانی بازگشت احراز هویت را بررسی کنید.",
    }, { status: duplicate ? 409 : 400, headers: noStore });
  }

  const userId = invited.user.id;
  const { error: membershipError } = await admin.from("sports_tenant_memberships").insert({
    tenant_id: context.tenantId,
    user_id: userId,
    role: "member",
    status: "invited",
  });
  if (membershipError) {
    await admin.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "ثبت دعوت سازمانی ناموفق بود؛ حساب دعوت‌شده به‌صورت جبرانی پاک‌سازی شد." }, { status: 409, headers: noStore });
  }

  const { error: linkError } = await admin.from("sports_member_accounts").insert({
    tenant_id: context.tenantId,
    member_id: memberId,
    user_id: userId,
    linked_by: context.user.id,
  });
  if (linkError) {
    await admin.from("sports_tenant_memberships").delete().eq("tenant_id", context.tenantId).eq("user_id", userId);
    await admin.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "اتصال پرونده به دعوت ناموفق بود؛ دعوت و عضویت ایجادشده به‌صورت جبرانی پاک‌سازی شدند." }, { status: 409, headers: noStore });
  }

  return NextResponse.json({
    user_id: userId,
    message: "دعوت‌نامه به ایمیل ارسال و پرونده به حساب دعوت‌شده متصل شد. پس از تأیید ایمیل و تعیین رمز توسط خود ورزشکار، او می‌تواند مدارک را ارسال کند؛ عضویت ورزشی تا تأیید مدیر غیرفعال می‌ماند.",
  }, { status: 201, headers: noStore });
}
