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
    if (!duplicate) {
      return NextResponse.json({
        error: "ارسال دعوت‌نامه ایمیلی انجام نشد؛ تنظیمات ایمیل یا نشانی مجاز بازگشت را بررسی کنید.",
      }, { status: 502, headers: noStore });
    }

    // Reuse an existing verified Auth account instead of creating a duplicate.
    let existingUser: { id: string; email_confirmed_at?: string | null } | null = null;
    for (let page = 1; page <= 10 && !existingUser; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return NextResponse.json({ error: "جست‌وجوی حساب موجود ناموفق بود." }, { status: 503, headers: noStore });
      existingUser = data.users.find((user) => user.email?.toLowerCase() === email) ?? null;
      if (data.users.length < 1000) break;
    }
    if (!existingUser) {
      return NextResponse.json({ error: "این ایمیل قبلاً ثبت شده، اما حساب قابل بازیابی نیست؛ از همان ایمیل ورود و سپس اتصال را از مسیر پشتیبانی پیگیری کنید." }, { status: 409, headers: noStore });
    }
    if (!existingUser.email_confirmed_at) {
      return NextResponse.json({ error: "این حساب قبلاً ایجاد شده اما ایمیل آن تأیید نشده است؛ ابتدا مالک حساب باید ایمیل را تأیید کند." }, { status: 409, headers: noStore });
    }

    const { data: userLink, error: userLinkError } = await admin.from("sports_member_accounts")
      .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", existingUser.id).maybeSingle();
    if (userLinkError) return NextResponse.json({ error: "بررسی اتصال حساب موجود ناموفق بود." }, { status: 503, headers: noStore });
    if (userLink) {
      return NextResponse.json({
        error: userLink.member_id === memberId
          ? "این حساب از قبل به همین پرونده متصل است."
          : "این حساب قبلاً به پرونده دیگری متصل شده است؛ اتصال خودکار مجاز نیست.",
      }, { status: 409, headers: noStore });
    }

    const { data: membership, error: membershipLookupError } = await admin.from("sports_tenant_memberships")
      .select("id,role,status").eq("tenant_id", context.tenantId).eq("user_id", existingUser.id).maybeSingle();
    if (membershipLookupError) return NextResponse.json({ error: "بررسی عضویت حساب موجود ناموفق بود." }, { status: 503, headers: noStore });
    if (membership && (membership.role !== "member" || !["active", "invited"].includes(membership.status))) {
      return NextResponse.json({ error: "حساب موجود در این سازمان نقش یا وضعیت قابل‌اتصال ندارد." }, { status: 409, headers: noStore });
    }

    let createdMembership = false;
    let activatedInvitation = false;
    if (!membership) {
      const { error } = await admin.from("sports_tenant_memberships").insert({
        tenant_id: context.tenantId, user_id: existingUser.id, role: "member", status: "active",
      });
      if (error) return NextResponse.json({ error: "ثبت دسترسی حساب موجود در سازمان ناموفق بود." }, { status: 409, headers: noStore });
      createdMembership = true;
    } else if (membership.status === "invited") {
      const { error } = await admin.from("sports_tenant_memberships").update({ status: "active" })
        .eq("id", membership.id).eq("tenant_id", context.tenantId).eq("user_id", existingUser.id).eq("status", "invited");
      if (error) return NextResponse.json({ error: "تکمیل عضویت حساب موجود ناموفق بود." }, { status: 409, headers: noStore });
      activatedInvitation = true;
    }

    const { error: linkError } = await admin.from("sports_member_accounts").insert({
      tenant_id: context.tenantId, member_id: memberId, user_id: existingUser.id, linked_by: context.user.id,
    });
    if (linkError) {
      if (createdMembership) await admin.from("sports_tenant_memberships").delete().eq("tenant_id", context.tenantId).eq("user_id", existingUser.id);
      if (activatedInvitation && membership) await admin.from("sports_tenant_memberships").update({ status: "invited" }).eq("id", membership.id);
      return NextResponse.json({ error: "اتصال حساب موجود به پرونده انجام نشد؛ وضعیت قبلی عضویت حفظ شد." }, { status: 409, headers: noStore });
    }

    return NextResponse.json({
      linked_existing_account: true,
      member_id: memberId,
      message: "حساب تأییدشده موجود بدون ساخت حساب تکراری به پرونده متصل شد. ورزشکار می‌تواند وارد پنل شود و کارت ملی را بارگذاری کند.",
    }, { status: 200, headers: noStore });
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
