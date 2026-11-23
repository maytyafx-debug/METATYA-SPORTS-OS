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
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند حساب ورزشکار بسازد." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات حساب معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = input.member_id;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const emailConfirmed = input.email_ownership_confirmed === true;

  if (typeof memberId !== "string" || !UUID.test(memberId) || !EMAIL.test(email) || email.length > 254 ||
      password.length < 12 || password.length > 72 || !emailConfirmed) {
    return NextResponse.json({ error: "پرونده، ایمیل، رمز اولیه یا تأیید مالکیت ایمیل معتبر نیست." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "ساخت حساب فعلاً فعال نیست؛ پیکربندی امن سرویس مدیریت حساب روی سرور انجام نشده است." }, { status: 503, headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,full_name").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده ورزشکار ناموفق بود." }, { status: 500, headers: noStore });
  if (!member) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      sports_os_provisioned: true,
      provisioned_tenant_id: context.tenantId,
      provisioned_member_id: memberId,
      provisioned_by: context.user.id,
    },
  });
  if (createError || !created.user) {
    const duplicate = /already|registered|exists/i.test(createError?.message ?? "");
    return NextResponse.json({ error: duplicate ? "این ایمیل قبلاً حساب کاربری دارد؛ از مسیر اتصال حساب موجود استفاده کنید." : "ساخت حساب احراز هویت ناموفق بود." }, { status: duplicate ? 409 : 400, headers: noStore });
  }

  const userId = created.user.id;
  const { error: membershipError } = await admin.from("sports_tenant_memberships").insert({
    tenant_id: context.tenantId,
    user_id: userId,
    role: "member",
    status: "active",
  });
  if (membershipError) {
    await admin.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "ثبت عضویت سازمانی ناموفق بود؛ حساب ایجادشده به‌صورت جبرانی حذف شد." }, { status: 409, headers: noStore });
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
    return NextResponse.json({ error: "اتصال پرونده ناموفق بود؛ حساب و عضویت ایجادشده به‌صورت جبرانی حذف شدند." }, { status: 409, headers: noStore });
  }

  return NextResponse.json({
    user_id: userId,
    message: "حساب ورزشکار ساخته و به پرونده متصل شد. رمز اولیه فقط در اختیار مدیر باقی مانده و باید از مسیر امن به صاحب حساب تحویل شود.",
  }, { status: 201, headers: noStore });
}
