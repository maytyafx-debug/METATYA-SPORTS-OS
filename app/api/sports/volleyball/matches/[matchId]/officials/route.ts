import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = ["first_referee", "second_referee", "scorer", "line_judge"] as const;

export async function GET(req: NextRequest, ctx: { params: Promise<{ matchId: string }> }) {
  const c = await resolveTenant(req);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: c.status });
  const { matchId } = await ctx.params;
  if (!UUID.test(matchId)) return NextResponse.json({ error: "شناسه مسابقه معتبر نیست." }, { status: 400 });

  const { data, error } = await c.supabase.from("sports_volleyball_match_officials")
    .select("id,user_id,official_role,status,created_at")
    .eq("tenant_id", c.tenantId).eq("match_id", matchId);
  if (error) return NextResponse.json({ error: "دریافت عوامل مسابقه ناموفق بود." }, { status: 500 });
  return NextResponse.json({ officials: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ matchId: string }> }) {
  const c = await resolveTenant(req);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: c.status });
  if (!["owner", "admin"].includes(c.role)) {
    return NextResponse.json({ error: "تخصیص داور و عوامل رسمی فقط با مجوز مالک یا مدیر انجام می‌شود." }, { status: 403 });
  }

  const { matchId } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!UUID.test(matchId) || !body || typeof body.member_id !== "string" ||
      !UUID.test(body.member_id) || !ROLES.includes(body.official_role)) {
    return NextResponse.json({ error: "شناسه عضو یا سمت رسمی معتبر نیست." }, { status: 400 });
  }

  // Resolve member -> auth user on the server. The browser never chooses user_id.
  const { data: account, error: accountError } = await c.supabase.from("sports_member_accounts")
    .select("member_id,user_id")
    .eq("tenant_id", c.tenantId).eq("member_id", body.member_id).maybeSingle();
  if (accountError) return NextResponse.json({ error: "بررسی اتصال حساب عضو ناموفق بود." }, { status: 500 });
  if (!account) return NextResponse.json({ error: "برای این عضو حساب کاربری یکتا و تأییدشده‌ای در این سازمان ثبت نشده است." }, { status: 400 });

  const { data: member, error: memberError } = await c.supabase.from("sports_members")
    .select("id,status").eq("tenant_id", c.tenantId).eq("id", account.member_id).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی وضعیت عضو ناموفق بود." }, { status: 500 });
  if (!member || member.status !== "active") {
    return NextResponse.json({ error: "عضویت این فرد در سازمان فعال نیست." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await c.supabase.from("sports_tenant_memberships")
    .select("user_id,role,status")
    .eq("tenant_id", c.tenantId).eq("user_id", account.user_id).eq("status", "active").maybeSingle();
  if (membershipError) return NextResponse.json({ error: "بررسی عضویت حساب کاربری ناموفق بود." }, { status: 500 });
  const isScorer = body.official_role === "scorer";
  if (!membership || (isScorer
    ? !["referee", "staff"].includes(membership.role)
    : membership.role !== "referee")) {
    return NextResponse.json({ error: "نقش فعال حساب برای این سمت رسمی مجاز نیست." }, { status: 400 });
  }

  if (!isScorer) {
    const { data: profile, error: profileError } = await c.supabase.from("sports_referee_profiles")
      .select("member_id,activity_status")
      .eq("tenant_id", c.tenantId).eq("member_id", account.member_id).maybeSingle();
    if (profileError) return NextResponse.json({ error: "بررسی پرونده داوری ناموفق بود." }, { status: 500 });
    if (!profile || profile.activity_status !== "active") {
      return NextResponse.json({ error: "پرونده داوری فعال برای این عضو ثبت نشده است." }, { status: 400 });
    }
  }

  const { data, error } = await c.supabase.from("sports_volleyball_match_officials").insert({
    tenant_id: c.tenantId,
    match_id: matchId,
    user_id: account.user_id,
    official_role: body.official_role,
    assigned_by: c.user.id,
  }).select("id,user_id,official_role,status").single();

  if (error) return NextResponse.json({ error: "تخصیص عامل مسابقه ناموفق بود." }, { status: 400 });
  return NextResponse.json({
    official: { ...data, member_id: account.member_id },
  }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
