import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const managers = new Set(["owner", "admin", "staff"]);

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });

  let query = context.supabase.from("sports_facility_bookings")
    .select("id,facility_id,requested_by,title,purpose,starts_at,ends_at,attendee_count,status,decision_note,reviewed_by,reviewed_at,created_at,sports_facilities!inner(name,facility_type)")
    .eq("tenant_id", context.tenantId);

  // Managers may review the organization queue; other members see only their own requests.
  if (!managers.has(context.role)) query = query.eq("requested_by", context.user.id);

  const { data, error } = await query.order("starts_at", { ascending: false }).limit(300);
  if (error) return NextResponse.json({ error: "دریافت درخواست‌های رزرو ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ bookings: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const facilityId = input.facility_id;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const purpose = typeof input.purpose === "string" && input.purpose.trim() ? input.purpose.trim() : null;
  const starts = typeof input.starts_at === "string" ? Date.parse(input.starts_at) : NaN;
  const ends = typeof input.ends_at === "string" ? Date.parse(input.ends_at) : NaN;
  const attendeeCount = input.attendee_count == null || input.attendee_count === "" ? null : Number(input.attendee_count);
  if (typeof facilityId !== "string" || !UUID.test(facilityId) || title.length < 2 || title.length > 180 ||
      !Number.isFinite(starts) || !Number.isFinite(ends) || ends <= starts ||
      (purpose !== null && purpose.length > 1000) ||
      (attendeeCount !== null && (!Number.isSafeInteger(attendeeCount) || attendeeCount < 1))) {
    return NextResponse.json({ error: "سالن، عنوان، بازه زمانی یا تعداد شرکت‌کنندگان معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (starts < Date.now() - 60_000) return NextResponse.json({ error: "زمان شروع رزرو نمی‌تواند در گذشته باشد." }, { status: 400, headers: noStore });

  const { data: facility, error: facilityError } = await context.supabase
    .from("sports_facilities")
    .select("id,status")
    .eq("id", facilityId)
    .eq("tenant_id", context.tenantId)
    .maybeSingle();
  if (facilityError) return NextResponse.json({ error: "بررسی وضعیت سالن ناموفق بود." }, { status: 500, headers: noStore });
  if (!facility) return NextResponse.json({ error: "سالن در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  if (facility.status !== "active") return NextResponse.json({ error: "ثبت درخواست فقط برای سالن فعال امکان‌پذیر است." }, { status: 409, headers: noStore });

  const { data, error } = await context.supabase.from("sports_facility_bookings").insert({
    tenant_id: context.tenantId, facility_id: facilityId, requested_by: context.user.id,
    title, purpose, starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(),
    attendee_count: attendeeCount, status: "pending",
  }).select("id,facility_id,title,starts_at,ends_at,attendee_count,status,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت درخواست رزرو انجام نشد؛ فعال بودن سالن و عضویت سازمانی را بررسی کنید." }, { status: 400, headers: noStore });
  return NextResponse.json({ booking: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مسئول مجاز می‌تواند درخواست رزرو را بررسی کند." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const status = input.status;
  const id = input.id;
  const note = typeof input.decision_note === "string" && input.decision_note.trim() ? input.decision_note.trim() : null;
  if (typeof id !== "string" || !UUID.test(id) || !["approved", "rejected", "cancelled"].includes(String(status)) ||
      (note !== null && note.length > 1000)) {
    return NextResponse.json({ error: "شناسه یا وضعیت تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_facility_bookings").update({
    status, decision_note: note,
  }).eq("id", id).eq("tenant_id", context.tenantId).eq("status", "pending")
    .select("id,facility_id,title,starts_at,ends_at,status,decision_note,reviewed_at").maybeSingle();
  if (error) {
    const conflict = /overlap|23P01/i.test(error.message);
    return NextResponse.json({ error: conflict ? "این بازه زمانی با یک رزرو تأییدشده دیگر تداخل دارد." : "تغییر وضعیت رزرو انجام نشد." }, { status: conflict ? 409 : 400, headers: noStore });
  }
  if (!data) return NextResponse.json({ error: "درخواست رزرو در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ booking: data }, { headers: noStore });
}
