import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const tenantId = request.headers.get("x-tenant-id")?.trim() ?? "";
  if (!UUID.test(tenantId)) {
    return NextResponse.json({ error: "شناسه سازمان معتبر نیست." }, { status: 400, headers: noStore });
  }

  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    supabase = await createSupabaseServerClient();
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "سرویس امن فعال‌سازی عضویت روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "برای پذیرش دعوت ابتدا هویت خود را تأیید و وارد حساب شوید." }, { status: 401, headers: noStore });
  }
  if (!user.email_confirmed_at) {
    return NextResponse.json({ error: "ایمیل حساب هنوز تأیید نشده است." }, { status: 403, headers: noStore });
  }

  const { data: tenant, error: tenantError } = await admin.from("sports_tenants")
    .select("id").eq("id", tenantId).eq("status", "active").maybeSingle();
  if (tenantError) {
    return NextResponse.json({ error: "بررسی وضعیت سازمان ناموفق بود." }, { status: 503, headers: noStore });
  }
  if (!tenant) {
    return NextResponse.json({ error: "سازمان فعال و معتبری پیدا نشد." }, { status: 404, headers: noStore });
  }

  const { data: membership, error: membershipError } = await admin.from("sports_tenant_memberships")
    .select("id,role,status").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (membershipError) {
    return NextResponse.json({ error: "بررسی دعوت عضویت ناموفق بود." }, { status: 503, headers: noStore });
  }
  if (!membership || membership.role !== "member" || !["invited", "active"].includes(membership.status)) {
    return NextResponse.json({ error: "دعوت معتبر و قابل‌پذیرشی برای این حساب در سازمان پیدا نشد." }, { status: 403, headers: noStore });
  }

  const { data: link, error: linkError } = await admin.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (linkError) {
    return NextResponse.json({ error: "بررسی اتصال پرونده ورزشکار ناموفق بود." }, { status: 503, headers: noStore });
  }
  if (!link) {
    return NextResponse.json({ error: "پرونده ورزشکاری به این دعوت متصل نیست؛ مدیر سازمان باید وضعیت را بررسی کند." }, { status: 409, headers: noStore });
  }

  // Tenant account access and sports membership activation are separate states.
  // An invited athlete must be able to enter the portal and submit identity documents
  // while the sports member record is still inactive and awaiting manager review.
  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,status").eq("id", link.member_id).eq("tenant_id", tenantId).maybeSingle();
  if (memberError) {
    return NextResponse.json({ error: "بررسی وضعیت پرونده ورزشکار ناموفق بود." }, { status: 503, headers: noStore });
  }
  if (!member || member.status === "suspended") {
    return NextResponse.json({ error: "پرونده معتبر و قابل‌پذیرشی برای این دعوت پیدا نشد." }, { status: 409, headers: noStore });
  }

  if (membership.status === "active") {
    return NextResponse.json({ ok: true, already_active: true }, { headers: noStore });
  }

  const { data: activated, error: activationError } = await admin.from("sports_tenant_memberships")
    .update({ status: "active" })
    .eq("id", membership.id).eq("tenant_id", tenantId).eq("user_id", user.id)
    .eq("role", "member").eq("status", "invited")
    .select("id").maybeSingle();

  if (activationError) {
    return NextResponse.json({ error: "فعال‌سازی عضویت ناموفق بود؛ وضعیت دعوت نیازمند بررسی مدیر است." }, { status: 503, headers: noStore });
  }
  if (!activated) {
    const { data: current, error: currentError } = await admin.from("sports_tenant_memberships")
      .select("status,role").eq("id", membership.id).eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
    if (currentError || current?.role !== "member" || current.status !== "active") {
      return NextResponse.json({ error: "وضعیت عضویت تغییر کرده است؛ برای ادامه با مدیر سازمان تماس بگیرید." }, { status: 409, headers: noStore });
    }
  }

  return NextResponse.json({ ok: true, already_active: false }, { headers: noStore });
}
