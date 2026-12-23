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
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند برای ورزشکار دعوت‌نامه صادر کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار دعوت معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = typeof input.member_id === "string" ? input.member_id : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!UUID.test(memberId) || !EMAIL.test(email) || email.length > 254 || input.email_ownership_confirmed !== true) {
    return NextResponse.json({ error: "پرونده، ایمیل یا تأیید مالکیت ایمیل معتبر نیست." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch {
    return NextResponse.json({ error: "سرویس امن دعوت حساب ورزشکار روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,full_name").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده ورزشکار ناموفق بود." }, { status: 503, headers: noStore });
  if (!member) return NextResponse.json({ error: "پرونده ورزشکار در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  const { data: existingLink, error: linkLookupError } = await admin.from("sports_member_accounts")
    .select("user_id").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (linkLookupError) return NextResponse.json({ error: "بررسی اتصال حساب قبلی ناموفق بود." }, { status: 503, headers: noStore });
  if (existingLink) return NextResponse.json({ error: "این پرونده قبلاً به حسابی متصل شده است؛ برای جلوگیری از اتصال تکراری، ابتدا همان حساب را بررسی کنید." }, { status: 409, headers: noStore });

  const redirectTo = new URL("/portal/accept-invitation", request.nextUrl.origin);
  redirectTo.searchParams.set("tenant", context.tenantId);
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: redirectTo.toString(),
    data: { sports_os_invited: true, invited_tenant_id: context.tenantId },
  });
  if (inviteError || !invited.user) {
    const duplicate = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json({
      error: duplicate
        ? "این ایمیل قبلاً حساب دارد. برای جلوگیری از ساخت حساب تکراری، باید حساب موجود به‌صورت کنترل‌شده به پرونده متصل شود."
        : "ارسال دعوت‌نامه ایمیلی انجام نشد؛ تنظیمات ایمیل یا نشانی مجاز بازگشت را بررسی کنید.",
    }, { status: duplicate ? 409 : 502, headers: noStore });
  }

  const userId = invited.user.id;
  const { error: membershipError } = await admin.from("sports_tenant_memberships").insert({
    tenant_id: context.tenantId, user_id: userId, role: "member", status: "invited",
  });
  if (membershipError) {
    await admin.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "ثبت دعوت در سازمان ناموفق بود؛ حساب دعوت‌شده پاک‌سازی شد تا دعوت تکراری یا بدون پرونده باقی نماند." }, { status: 409, headers: noStore });
  }

  const { error: linkError } = await admin.from("sports_member_accounts").insert({
    tenant_id: context.tenantId, member_id: memberId, user_id: userId, linked_by: context.user.id,
  });
  if (linkError) {
    await admin.from("sports_tenant_memberships").delete().eq("tenant_id", context.tenantId).eq("user_id", userId);
    await admin.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "اتصال دعوت به پرونده ناموفق بود؛ عضویت و حساب دعوت‌شده پاک‌سازی شدند." }, { status: 409, headers: noStore });
  }

  return NextResponse.json({
    invited: true,
    member_id: memberId,
    message: "دعوت‌نامه به ایمیل ورزشکار ارسال و حساب به پرونده موجود متصل شد. پس از پذیرش دعوت، کارت دیجیتال و بارگذاری کارت ملی در پنل او فعال می‌شود.",
  }, { status: 201, headers: noStore });
}
