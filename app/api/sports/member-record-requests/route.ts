import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields: Record<string, Set<string>> = {
  profile: new Set(["full_name", "sport_type", "category"]),
  honor: new Set(["title", "competition_name", "achievement_year", "achievement_level", "medal_type", "description"]),
  result: new Set(["score", "rank", "notes"]),
};

async function getMember(context: Awaited<ReturnType<typeof resolveTenant>>) {
  if (!context.ok || context.role !== "member") return null;
  const { data } = await context.supabase.from("sports_member_accounts").select("member_id")
    .eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  return data?.member_id ?? null;
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const manager = canManageMemberships(context.role);
  if (!manager && context.role !== "member") return NextResponse.json({ error: "اجازه مشاهده درخواست‌های اصلاح را ندارید." }, { status: 403, headers: noStore });
  const memberId = manager ? null : await getMember(context);
  if (!manager && !memberId) return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });
  let query = context.supabase.from("sports_member_record_change_requests")
    .select("id,member_id,target_type,target_id,field_name,requested_value,reason,status,review_note,reviewed_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(200);
  if (memberId) query = query.eq("member_id", memberId);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "دریافت درخواست‌های اصلاح ناموفق بود." }, { status: 500, headers: noStore });
  const rows = data ?? [];
  const ids = [...new Set(rows.map((row) => row.member_id))];
  const namesResult = manager && ids.length
    ? await context.supabase.from("sports_members").select("id,full_name").eq("tenant_id", context.tenantId).in("id", ids)
    : { data: [], error: null };
  if (namesResult.error) return NextResponse.json({ error: "دریافت نام ورزشکاران ناموفق بود." }, { status: 500, headers: noStore });
  const names = new Map((namesResult.data ?? []).map((row) => [row.id, row.full_name]));
  return NextResponse.json({ requests: rows.map((row) => ({ ...row, member_name: names.get(row.member_id) ?? null })) }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "member") return NextResponse.json({ error: "ثبت درخواست اصلاح فقط از پنل ورزشکار مجاز است." }, { status: 403, headers: noStore });
  const memberId = await getMember(context);
  if (!memberId) return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const targetType = typeof input.target_type === "string" ? input.target_type : "";
  const targetId = typeof input.target_id === "string" ? input.target_id : "";
  const fieldName = typeof input.field_name === "string" ? input.field_name : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!fields[targetType] || !fields[targetType].has(fieldName) || !UUID.test(targetId) || reason.length < 5 || reason.length > 1000) {
    return NextResponse.json({ error: "نوع سابقه، فیلد یا دلیل درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  let value: string | number | null = input.value === null ? null : typeof input.value === "string" || typeof input.value === "number" ? input.value : null;
  if (value === null && input.value !== null) return NextResponse.json({ error: "مقدار پیشنهادی معتبر نیست." }, { status: 400, headers: noStore });
  if (typeof value === "string") value = value.trim();
  if (targetType === "profile") {
    if (targetId !== memberId || typeof value !== "string" || value.length < 2 || value.length > (fieldName === "full_name" ? 150 : 100)) {
      return NextResponse.json({ error: "مقدار اصلاح مشخصات معتبر نیست." }, { status: 400, headers: noStore });
    }
  } else if (targetType === "honor") {
    const { data: honor } = await context.supabase.from("sports_honors").select("id")
      .eq("id", targetId).eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
    if (!honor) return NextResponse.json({ error: "افتخار در پرونده شما پیدا نشد." }, { status: 404, headers: noStore });
    if (fieldName === "achievement_year") {
      const year = Number(value); if (!Number.isInteger(year) || year < 1900 || year > 2200) return NextResponse.json({ error: "سال افتخار معتبر نیست." }, { status: 400, headers: noStore });
      value = year;
    } else if (fieldName === "medal_type" && value !== null && !["gold", "silver", "bronze"].includes(String(value))) {
      return NextResponse.json({ error: "نوع مدال معتبر نیست." }, { status: 400, headers: noStore });
    } else if (fieldName === "achievement_level" && value !== null && !["local", "provincial", "national", "international"].includes(String(value))) {
      return NextResponse.json({ error: "سطح افتخار معتبر نیست." }, { status: 400, headers: noStore });
    } else if (typeof value === "string" && value.length > (fieldName === "description" ? 3000 : fieldName === "competition_name" ? 200 : 200)) {
      return NextResponse.json({ error: "مقدار اصلاح بیش از حد مجاز است." }, { status: 400, headers: noStore });
    }
  } else {
    const { data: resultRow } = await context.supabase.from("sports_results").select("id")
      .eq("id", targetId).eq("tenant_id", context.tenantId).eq("member_id", memberId).eq("status", "active").maybeSingle();
    if (!resultRow) return NextResponse.json({ error: "نتیجه فعال در پرونده شما پیدا نشد." }, { status: 404, headers: noStore });
    if (fieldName === "rank") {
      const rank = Number(value); if (!Number.isInteger(rank) || rank < 1 || rank > 999) return NextResponse.json({ error: "رتبه معتبر نیست." }, { status: 400, headers: noStore });
      value = rank;
    } else if (fieldName === "score") {
      const score = Number(value); if (!Number.isFinite(score) || score < 0 || score > 99999999) return NextResponse.json({ error: "امتیاز معتبر نیست." }, { status: 400, headers: noStore });
      value = score;
    } else if (typeof value === "string" && value.length > 1000) return NextResponse.json({ error: "توضیح بیش از حد مجاز است." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_member_record_change_requests").insert({
    tenant_id: context.tenantId, member_id: memberId, created_by: context.user.id,
    target_type: targetType, target_id: targetId, field_name: fieldName,
    requested_value: { value }, reason, status: "pending",
  }).select("id,target_type,target_id,field_name,requested_value,reason,status,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت درخواست اصلاح ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ request: data, message: "درخواست اصلاح برای بررسی مدیر ثبت شد." }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر مجاز می‌تواند درخواست اصلاح را بررسی کند." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id) || !["approved", "rejected", "needs_info"].includes(String(input.decision))
    || (input.note !== undefined && input.note !== null && typeof input.note !== "string")) {
    return NextResponse.json({ error: "شناسه یا تصمیم بررسی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 1000) return NextResponse.json({ error: "یادداشت بررسی بیش از حد مجاز است." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.rpc("review_sports_member_record_change_request", {
    p_request_id: input.id, p_tenant_id: context.tenantId, p_decision: input.decision, p_note: note || null,
  });
  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: status === 404 ? "درخواست در سازمان فعال پیدا نشد." : "بررسی و اعمال اصلاح ناموفق بود." }, { status, headers: noStore });
  }
  return NextResponse.json({ decision: data }, { headers: noStore });
}
