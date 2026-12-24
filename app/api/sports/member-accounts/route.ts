import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه مدیریت اتصال حساب‌ها را دارد." }, { status: 403, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "سرویس امن دریافت حساب‌های عضو روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const [membersResult, candidatesResult, linksResult] = await Promise.all([
    context.supabase.from("sports_members").select("id,full_name,sport_type,status")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(500),
    admin.from("sports_tenant_memberships").select("user_id,role")
      .eq("tenant_id", context.tenantId).eq("status", "active").eq("role", "member")
      .order("created_at", { ascending: false }).limit(500),
    context.supabase.from("sports_member_accounts").select("member_id,user_id,created_at")
      .eq("tenant_id", context.tenantId),
  ]);

  if (membersResult.error || candidatesResult.error || linksResult.error) {
    return NextResponse.json({ error: "دریافت فهرست اتصال حساب‌ها ناموفق بود. دسترسی سرویس یا ساختار داده را بررسی کنید." }, { status: 503, headers: noStore });
  }

  return NextResponse.json({
    members: membersResult.data ?? [],
    candidates: candidatesResult.data ?? [],
    links: linksResult.data ?? [],
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان می‌تواند پرونده را به حساب ورزشکار متصل کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات اتصال معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id)
    || typeof input.user_id !== "string" || !UUID.test(input.user_id)) {
    return NextResponse.json({ error: "شناسه پرونده یا حساب کاربری معتبر نیست." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "سرویس امن اتصال حساب‌ها روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const [{ data: member, error: memberError }, { data: target, error: targetError }] = await Promise.all([
    admin.from("sports_members").select("id").eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle(),
    admin.from("sports_tenant_memberships").select("user_id").eq("tenant_id", context.tenantId)
      .eq("user_id", input.user_id).eq("role", "member").eq("status", "active").maybeSingle(),
  ]);

  if (memberError || targetError) {
    return NextResponse.json({ error: "بررسی پرونده و حساب مقصد ناموفق بود." }, { status: 500, headers: noStore });
  }
  if (!member || !target) {
    return NextResponse.json({ error: "پرونده یا حساب عضو فعال در این سازمان پیدا نشد." }, { status: 404, headers: noStore });
  }

  const { data, error } = await admin
    .from("sports_member_accounts")
    .insert({
      tenant_id: context.tenantId,
      member_id: input.member_id,
      user_id: input.user_id,
      linked_by: context.user.id,
    })
    .select("id,member_id,created_at")
    .single();

  if (error?.code === "23505") {
    return NextResponse.json({ error: "این پرونده یا حساب قبلاً به یکدیگر متصل شده‌اند." }, { status: 409, headers: noStore });
  }
  if (error || !data) {
    return NextResponse.json({ error: "اتصال پرونده به حساب انجام نشد." }, { status: 400, headers: noStore });
  }

  return NextResponse.json({ link: data }, { status: 201, headers: noStore });
}
