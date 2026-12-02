import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin", "staff"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { ok: false as const, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!managers.has(context.role)) return { ok: false as const, response: NextResponse.json({ error: "دسترسی مدیریت تقویم برای نقش شما مجاز نیست." }, { status: 403, headers: noStore }) };
  return { ok: true as const, context };
}

export async function GET(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.ok) return result.response;
  const facilityId = request.nextUrl.searchParams.get("facility_id");
  if (!facilityId || !UUID.test(facilityId)) return NextResponse.json({ error: "شناسه مکان معتبر نیست." }, { status: 400, headers: noStore });
  const { context } = result;
  const [facility, hours, blocks] = await Promise.all([
    context.supabase.from("sports_facilities").select("id,name,timezone").eq("id", facilityId).eq("tenant_id", context.tenantId).maybeSingle(),
    context.supabase.from("sports_facility_hours").select("day_of_week,opens_at,closes_at,is_closed").eq("facility_id", facilityId).eq("tenant_id", context.tenantId).order("day_of_week"),
    context.supabase.from("sports_facility_blocks").select("id,block_type,starts_at,ends_at,reason,status,created_at").eq("facility_id", facilityId).eq("tenant_id", context.tenantId).order("starts_at", { ascending: true }).limit(200),
  ]);
  if (facility.error || hours.error || blocks.error) return NextResponse.json({ error: "دریافت تقویم عملیاتی مکان ناموفق بود." }, { status: 500, headers: noStore });
  if (!facility.data) return NextResponse.json({ error: "مکان در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ facility: facility.data, hours: hours.data ?? [], blocks: blocks.data ?? [] }, { headers: noStore });
}

export async function PUT(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.ok) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار ساعات کاری معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const facilityId = input.facility_id;
  const hours = input.hours;
  if (typeof facilityId !== "string" || !UUID.test(facilityId) || !Array.isArray(hours) || hours.length !== 7) {
    return NextResponse.json({ error: "شناسه مکان و هفت روز هفته الزامی است." }, { status: 400, headers: noStore });
  }
  const seen = new Set<number>();
  for (const value of hours) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return NextResponse.json({ error: "یکی از روزهای هفته معتبر نیست." }, { status: 400, headers: noStore });
    const day = (value as Record<string, unknown>).day_of_week;
    const closed = (value as Record<string, unknown>).is_closed;
    const open = (value as Record<string, unknown>).opens_at;
    const close = (value as Record<string, unknown>).closes_at;
    if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6 || seen.has(day) ||
        typeof closed !== "boolean" ||
        (!closed && (typeof open !== "string" || !TIME.test(open) || typeof close !== "string" || !TIME.test(close) || open >= close))) {
      return NextResponse.json({ error: "ساعات کاری یکی از روزها معتبر نیست؛ زمان پایان باید بعد از شروع باشد." }, { status: 400, headers: noStore });
    }
    seen.add(day);
  }
  if (seen.size !== 7) return NextResponse.json({ error: "برای هر روز هفته باید یک وضعیت مشخص شود." }, { status: 400, headers: noStore });
  const { error } = await context.supabase.rpc("set_sports_facility_weekly_hours", { p_facility_id: facilityId, p_hours: hours });
  if (error) return NextResponse.json({ error: "ذخیره ساعات کاری انجام نشد؛ دسترسی و شناسه مکان را بررسی کنید." }, { status: 400, headers: noStore });
  return NextResponse.json({ message: "ساعات کاری هفتگی با موفقیت ذخیره شد." }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.ok) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار بازه مسدودشده معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const facilityId = input.facility_id;
  const type = input.block_type;
  const starts = typeof input.starts_at === "string" ? Date.parse(input.starts_at) : NaN;
  const ends = typeof input.ends_at === "string" ? Date.parse(input.ends_at) : NaN;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (typeof facilityId !== "string" || !UUID.test(facilityId) ||
      !["maintenance", "closure", "private_event"].includes(String(type)) ||
      !Number.isFinite(starts) || !Number.isFinite(ends) || ends <= starts ||
      starts < Date.now() - 60_000 || ends - starts > 366 * 86400000 || reason.length > 500) {
    return NextResponse.json({ error: "نوع، بازه زمانی یا توضیح مسدودسازی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_facility_blocks").insert({
    tenant_id: context.tenantId, facility_id: facilityId, block_type: type,
    starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(),
    reason: reason || null, created_by: context.user.id, status: "active",
  }).select("id,facility_id,block_type,starts_at,ends_at,reason,status,created_at").single();
  if (error) {
    const conflict = /overlap|23P01/i.test(error.message);
    return NextResponse.json({ error: conflict ? "این بازه با یک رزرو قطعی تداخل دارد و قابل مسدودسازی نیست." : "ثبت بازه مسدودشده ناموفق بود." }, { status: conflict ? 409 : 400, headers: noStore });
  }
  return NextResponse.json({ block: data, message: "بازه مسدودسازی ثبت شد." }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.ok) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار لغو بازه معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id)) return NextResponse.json({ error: "شناسه بازه معتبر نیست." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_facility_blocks")
    .update({ status: "cancelled" }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
    .select("id,status").maybeSingle();
  if (error) return NextResponse.json({ error: "لغو بازه مسدودشده ناموفق بود." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "بازه فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ block: data, message: "بازه مسدودشده لغو شد." }, { headers: noStore });
}
