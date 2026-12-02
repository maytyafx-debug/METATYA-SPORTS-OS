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

const EVENT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function PATCH(req: NextRequest) {
 const context=await resolveTenant(req); if(!context.ok) return NextResponse.json({error:context.error},{status:context.status});
 if(context.role!=="owner"&&context.role!=="admin") return NextResponse.json({error:"اجازه اصلاح رویداد را ندارید."},{status:403});
 const body:unknown=await req.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body)) return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>; if(typeof input.id!=="string"||!EVENT_UUID.test(input.id)) return NextResponse.json({error:"شناسه رویداد معتبر نیست."},{status:400});
 if(input.action==="cancel") {
  const {data,error}=await context.supabase.from("sports_events").update({status:"cancelled"}).eq("id",input.id).eq("tenant_id",context.tenantId).select("id,status").maybeSingle();
  if(error||!data) return NextResponse.json({error:"لغو رویداد انجام نشد."},{status:400});
  return NextResponse.json({event:data},{headers:{"Cache-Control":"private, no-store"}});
 }
 const title=typeof input.title==="string"?input.title.trim():"", sportType=typeof input.sport_type==="string"?input.sport_type.trim():null, location=typeof input.location==="string"?input.location.trim():null;
 if(title.length<2||title.length>200||typeof input.event_date!=="string"||Number.isNaN(Date.parse(input.event_date))||(sportType&&sportType.length>100)||(location&&location.length>200)) return NextResponse.json({error:"اطلاعات رویداد معتبر نیست."},{status:400});
 const catalogue=await resolveSportCatalogueSelection(context.supabase,input.sport_catalogue_id,sportType); if(!catalogue.ok) return NextResponse.json({error:catalogue.error},{status:400});
 const {data,error}=await context.supabase.from("sports_events").update({title,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,event_date:new Date(input.event_date).toISOString(),location}).eq("id",input.id).eq("tenant_id",context.tenantId).select("id,title,event_date").maybeSingle();
 if(error||!data) return NextResponse.json({error:"اصلاح رویداد انجام نشد."},{status:400});
 return NextResponse.json({event:data},{headers:{"Cache-Control":"private, no-store"}});
}
