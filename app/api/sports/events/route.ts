import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canCancelEvent, canCreateEvent, canReadEvents, canUpdateEvent, canPublishEvents } from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_FIELDS = "id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at";
const EVENT_STATUSES = ["scheduled", "ongoing", "completed", "cancelled"] as const;
function recordBody(value: unknown): value is Record<string, unknown> { return Boolean(value && typeof value === "object" && !Array.isArray(value)); }
function validReason(value: unknown): value is string { return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500; }

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadEvents(context.role)) return NextResponse.json({ error: "اجازه مشاهده رویدادها را ندارید." }, { status: 403 });
  const { data, error } = await context.supabase.from("sports_events").select(EVENT_FIELDS)
    .eq("tenant_id", context.tenantId).order("event_date");
  if (error) return NextResponse.json({ error: "دریافت رویدادها ناموفق بود." }, { status: 500 });
  return NextResponse.json({ events: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateEvent(context.role)) return NextResponse.json({ error: "اجازه ثبت رویداد ندارید." }, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body) || typeof body.title !== "string" || body.title.trim().length < 2 || body.title.trim().length > 200 ||
      typeof body.event_date !== "string" || Number.isNaN(Date.parse(body.event_date))) {
    return NextResponse.json({ error: "عنوان و تاریخ معتبر رویداد الزامی است." }, { status: 400 });
  }
  const sportType = typeof body.sport_type === "string" ? body.sport_type.trim() : null;
  const location = typeof body.location === "string" ? body.location.trim() : null;
  if ((sportType !== null && sportType.length > 100) || (location !== null && location.length > 200)) {
    return NextResponse.json({ error: "اطلاعات رشته یا محل رویداد بیش از حد طولانی است." }, { status: 400 });
  }
  const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
  const { data, error } = await context.supabase.from("sports_events").insert({
    tenant_id: context.tenantId, title: body.title.trim(), sport_type: catalogue.label, sport_catalogue_id: catalogue.id,
    event_date: new Date(body.event_date).toISOString(), location,
  }).select(EVENT_FIELDS).single();
  if (error) return NextResponse.json({ error: "ثبت رویداد ناموفق بود." }, { status: 400 });
  return NextResponse.json({ event: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdateEvent(context.role)) return NextResponse.json({ error: "اجازه ویرایش رویداد را ندارید." }, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body) || typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "شناسه رویداد معتبر نیست." }, { status: 400 });
  }
  if (!validReason(body.change_reason)) return NextResponse.json({ error: "برای ثبت تاریخچه، دلیل تغییر (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
  if (body.status !== undefined && !EVENT_STATUSES.includes(body.status as typeof EVENT_STATUSES[number])) {
    return NextResponse.json({ error: "وضعیت رویداد معتبر نیست." }, { status: 400 });
  }
  if (body.status === "cancelled" && !canCancelEvent(context.role)) {
    return NextResponse.json({ error: "اجازه لغو رویداد را ندارید." }, { status: 403 });
  }

  if (body.action === "publish" || body.action === "unpublish") {
    if (!canPublishEvents(context.role)) return NextResponse.json({ error: "انتشار عمومی فقط برای مالک یا مدیر سازمان مجاز است." }, { status: 403 });
    if (!validReason(body.change_reason)) return NextResponse.json({ error: "دلیل انتشار یا لغو انتشار (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
    const { data: existing, error: lookupError } = await context.supabase.from("sports_events")
      .select("id,status").eq("id", body.id).eq("tenant_id", context.tenantId).maybeSingle();
    if (lookupError) return NextResponse.json({ error: "بررسی رویداد ممکن نشد." }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "رویداد پیدا نشد." }, { status: 404 });
    if (body.action === "publish" && existing.status === "cancelled") return NextResponse.json({ error: "رویداد لغوشده قابل انتشار نیست." }, { status: 409 });
    if (body.action === "unpublish") {
      const { data: publicResults, error: resultsError } = await context.supabase.from("sports_results")
        .select("id").eq("event_id", body.id).eq("tenant_id", context.tenantId).eq("is_public", true).limit(1);
      if (resultsError) return NextResponse.json({ error: "بررسی نتایج منتشرشده مسابقه ممکن نشد." }, { status: 500 });
      if (publicResults?.length) return NextResponse.json({ error: "ابتدا انتشار نتایج عمومی این مسابقه را لغو کنید؛ سپس مسابقه را از پورتال خارج کنید." }, { status: 409 });
    }
    const publishing = body.action === "publish";
    const { data, error } = await context.supabase.from("sports_events").update({
      is_public: publishing, published_at: publishing ? new Date().toISOString() : null,
      published_by: publishing ? context.user.id : null, change_reason: body.change_reason.trim(),
    }).eq("id", body.id).eq("tenant_id", context.tenantId).select(EVENT_FIELDS).maybeSingle();
    if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار رویداد ناموفق بود؛ migration انتشار باید در محیط اعمال شده باشد." }, { status: 400 });
    if (!data) return NextResponse.json({ error: "رویداد پیدا نشد." }, { status: 404 });
    return NextResponse.json({ event: data }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const updates: Record<string, unknown> = { change_reason: body.change_reason.trim() };
  if (body.title !== undefined) {
    if (typeof body.title !== "string" || body.title.trim().length < 2 || body.title.trim().length > 200) return NextResponse.json({ error: "عنوان رویداد معتبر نیست." }, { status: 400 });
    updates.title = body.title.trim();
  }
  if (body.sport_type !== undefined || body.sport_catalogue_id !== undefined) {
    const sportType = typeof body.sport_type === "string" ? body.sport_type.trim() : null;
    if (sportType !== null && sportType.length > 100) return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400 });
    const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
    if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
    updates.sport_type = catalogue.label;
    updates.sport_catalogue_id = catalogue.id;
  }
  if (body.event_date !== undefined) {
    if (typeof body.event_date !== "string" || Number.isNaN(Date.parse(body.event_date))) return NextResponse.json({ error: "تاریخ رویداد معتبر نیست." }, { status: 400 });
    updates.event_date = new Date(body.event_date).toISOString();
  }
  if (body.location !== undefined) {
    if (body.location !== null && (typeof body.location !== "string" || body.location.trim().length > 200)) return NextResponse.json({ error: "محل رویداد معتبر نیست." }, { status: 400 });
    updates.location = typeof body.location === "string" && body.location.trim() ? body.location.trim() : null;
  }
  if (body.status !== undefined) updates.status = body.status;
  if (Object.keys(updates).length === 1) return NextResponse.json({ error: "موردی برای ویرایش انتخاب نشده است." }, { status: 400 });

  const { data, error } = await context.supabase.from("sports_events").update(updates)
    .eq("id", body.id).eq("tenant_id", context.tenantId).select(EVENT_FIELDS).maybeSingle();
  if (error) return NextResponse.json({ error: "ویرایش رویداد ناموفق بود؛ مجوز پایگاه‌داده و migrationهای محیط را بررسی کنید." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "رویداد پیدا نشد." }, { status: 404 });
  return NextResponse.json({ event: data }, { headers: { "Cache-Control": "private, no-store" } });
}
