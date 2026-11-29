import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canCreateEvent, canReadEvents } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canReadEvents(context.role)) return NextResponse.json({ error: "اجازه مشاهده رویدادها را ندارید." }, { status: 403, headers: noStore });

  const { data, error } = await context.supabase
    .from("sports_events")
    .select("id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at,registration_open,registration_deadline,max_participants")
    .eq("tenant_id", context.tenantId)
    .order("event_date");

  if (error) return NextResponse.json({ error: "دریافت رویدادها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ events: data ?? [], can_manage: canCreateEvent(context.role) }, { headers: noStore });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canCreateEvent(context.role)) return NextResponse.json({ error: "اجازه ثبت رویداد ندارید." }, { status: 403, headers: noStore });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات رویداد معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.title !== "string" || input.title.trim().length < 2 || input.title.trim().length > 200 ||
      typeof input.event_date !== "string" || Number.isNaN(Date.parse(input.event_date))) {
    return NextResponse.json({ error: "عنوان و تاریخ معتبر رویداد الزامی است." }, { status: 400, headers: noStore });
  }

  const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
  const location = typeof input.location === "string" ? input.location.trim() : null;
  if ((sportType !== null && sportType.length > 100) || (location !== null && location.length > 200)) {
    return NextResponse.json({ error: "اطلاعات رشته یا محل رویداد بیش از حد طولانی است." }, { status: 400, headers: noStore });
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_events").insert({
    tenant_id: context.tenantId, title: input.title.trim(), sport_type: catalogue.label, sport_catalogue_id: catalogue.id,
    event_date: new Date(input.event_date).toISOString(), location,
  }).select("id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at").single();

  if (error) return NextResponse.json({ error: "ثبت رویداد ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ event: data }, { status: 201, headers: noStore });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canCreateEvent(context.role)) return NextResponse.json({ error: "فقط مدیر مجاز می‌تواند تنظیمات رویداد را تغییر دهد." }, { status: 403, headers: noStore });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات رویداد معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "شناسه رویداد معتبر نیست." }, { status: 400, headers: noStore });

  const update: Record<string, unknown> = {};
  if ("is_public" in input) {
    if (typeof input.is_public !== "boolean") return NextResponse.json({ error: "وضعیت انتشار معتبر نیست." }, { status: 400, headers: noStore });
    update.is_public = input.is_public;
    update.published_at = input.is_public ? new Date().toISOString() : null;
    update.published_by = input.is_public ? context.user.id : null;
  }
  if ("registration_open" in input) {
    if (typeof input.registration_open !== "boolean") return NextResponse.json({ error: "وضعیت ثبت‌نام معتبر نیست." }, { status: 400, headers: noStore });
    update.registration_open = input.registration_open;
  }
  if ("registration_deadline" in input) {
    if (input.registration_deadline === null || input.registration_deadline === "") update.registration_deadline = null;
    else if (typeof input.registration_deadline !== "string" || Number.isNaN(Date.parse(input.registration_deadline)) || Date.parse(input.registration_deadline) <= Date.now()) {
      return NextResponse.json({ error: "مهلت ثبت‌نام باید یک تاریخ معتبر در آینده باشد." }, { status: 400, headers: noStore });
    } else update.registration_deadline = new Date(input.registration_deadline).toISOString();
  }
  if ("max_participants" in input) {
    if (input.max_participants === null || input.max_participants === "") update.max_participants = null;
    else if (!Number.isInteger(input.max_participants) || Number(input.max_participants) < 1 || Number(input.max_participants) > 50000) {
      return NextResponse.json({ error: "ظرفیت باید عددی بین ۱ تا ۵۰٬۰۰۰ باشد." }, { status: 400, headers: noStore });
    } else update.max_participants = input.max_participants;
  }
  if ("status" in input) {
    if (!["scheduled", "ongoing", "completed", "cancelled"].includes(String(input.status))) {
      return NextResponse.json({ error: "وضعیت رویداد معتبر نیست." }, { status: 400, headers: noStore });
    }
    update.status = input.status;
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: "هیچ تنظیم قابل تغییری ارسال نشده است." }, { status: 400, headers: noStore });
  const { data: currentEvent, error: currentEventError } = await context.supabase
    .from("sports_events")
    .select("id,is_public,status,event_date,registration_deadline")
    .eq("tenant_id", context.tenantId)
    .eq("id", id)
    .maybeSingle();
  if (currentEventError) return NextResponse.json({ error: "بررسی وضعیت فعلی رویداد ناموفق بود." }, { status: 500, headers: noStore });
  if (!currentEvent) return NextResponse.json({ error: "رویداد یافت نشد." }, { status: 404, headers: noStore });

  const resultingPublic = typeof update.is_public === "boolean" ? update.is_public : currentEvent.is_public;
  const resultingStatus = typeof update.status === "string" ? update.status : currentEvent.status;
  if (update.registration_open === true && (!resultingPublic || resultingStatus !== "scheduled" || Date.parse(currentEvent.event_date) <= Date.now())) {
    return NextResponse.json({ error: "ثبت‌نام فقط برای رویداد منتشرشده، زمان‌بندی‌شده و آینده قابل فعال‌سازی است." }, { status: 400, headers: noStore });
  }
  const resultingDeadline = typeof update.registration_deadline === "string"
    ? Date.parse(update.registration_deadline)
    : currentEvent.registration_deadline ? Date.parse(currentEvent.registration_deadline) : null;
  if (resultingDeadline !== null && resultingDeadline >= Date.parse(currentEvent.event_date)) {
    return NextResponse.json({ error: "مهلت ثبت‌نام باید پیش از زمان برگزاری رویداد باشد." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_events")
    .update(update)
    .eq("tenant_id", context.tenantId)
    .eq("id", id)
    .select("id,title,event_date,status,is_public,registration_open,registration_deadline,max_participants")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "به‌روزرسانی رویداد ناموفق بود." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "رویداد یافت نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ event: data }, { headers: noStore });
}
