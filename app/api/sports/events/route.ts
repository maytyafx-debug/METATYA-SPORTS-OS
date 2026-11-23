import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canCreateEvent, canReadEvents } from "@/lib/tenancy/permissions";

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadEvents(context.role)) return NextResponse.json({ error: "اجازه مشاهده رویدادها را ندارید." }, { status: 403 });

  const { data, error } = await context.supabase
    .from("sports_events")
    .select("id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at")
    .eq("tenant_id", context.tenantId)
    .order("event_date");

  if (error) return NextResponse.json({ error: "دریافت رویدادها ناموفق بود." }, { status: 500 });
  return NextResponse.json({ events: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateEvent(context.role)) return NextResponse.json({ error: "اجازه ثبت رویداد ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات رویداد معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.title !== "string" || input.title.trim().length < 2 || input.title.trim().length > 200 ||
      typeof input.event_date !== "string" || Number.isNaN(Date.parse(input.event_date))) {
    return NextResponse.json({ error: "عنوان و تاریخ معتبر رویداد الزامی است." }, { status: 400 });
  }

  const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
  const location = typeof input.location === "string" ? input.location.trim() : null;
  if ((sportType !== null && sportType.length > 100) || (location !== null && location.length > 200)) {
    return NextResponse.json({ error: "اطلاعات رشته یا محل رویداد بیش از حد طولانی است." }, { status: 400 });
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
  const { data, error } = await context.supabase.from("sports_events").insert({
    tenant_id: context.tenantId, title: input.title.trim(), sport_type: catalogue.label, sport_catalogue_id: catalogue.id,
    event_date: new Date(input.event_date).toISOString(), location,
  }).select("id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at").single();

  if (error) return NextResponse.json({ error: "ثبت رویداد ناموفق بود." }, { status: 400 });
  return NextResponse.json({ event: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
