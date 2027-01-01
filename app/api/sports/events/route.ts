import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canCreateEvent, canReadEvents } from "@/lib/tenancy/permissions";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseEvent(input:Record<string,unknown>) {
 const title=typeof input.title==="string"?input.title.trim():"";
 const eventDate=typeof input.event_date==="string"?input.event_date:"";
 const sportType=typeof input.sport_type==="string"?input.sport_type.trim():null;
 const location=typeof input.location==="string"?input.location.trim():null;
 const opens=typeof input.registration_opens_at==="string"&&input.registration_opens_at?input.registration_opens_at:null;
 const closes=typeof input.registration_closes_at==="string"&&input.registration_closes_at?input.registration_closes_at:null;
 const capacity=input.registration_capacity==null||input.registration_capacity===""?null:Number(input.registration_capacity);
 const instructions=typeof input.registration_instructions==="string"?input.registration_instructions.trim():null;
 if(title.length<2||title.length>200||!eventDate||Number.isNaN(Date.parse(eventDate))) return {error:"عنوان و تاریخ معتبر رویداد الزامی است."};
 if(location&&location.length>200||sportType&&sportType.length>100||instructions&&instructions.length>4000) return {error:"طول یکی از اطلاعات از حد مجاز بیشتر است."};
 if(capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>100000)) return {error:"ظرفیت ثبت‌نام معتبر نیست."};
 if(opens&&Number.isNaN(Date.parse(opens))||closes&&Number.isNaN(Date.parse(closes))) return {error:"بازه ثبت‌نام معتبر نیست."};
 if(opens&&closes&&Date.parse(opens)>Date.parse(closes)) return {error:"زمان شروع ثبت‌نام باید قبل از پایان آن باشد."};
 return {value:{title,sportType,location,eventDate,opens,closes,capacity,instructions,isPublic:input.is_public===true}};
}
export async function GET(req:NextRequest) {
 const c=await resolveTenant(req); if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(!canReadEvents(c.role))return NextResponse.json({error:"اجازه مشاهده رویدادها را ندارید."},{status:403});
 const {data,error}=await c.supabase.from("sports_events").select("id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions").eq("tenant_id",c.tenantId).order("event_date").limit(100);
 if(error)return NextResponse.json({error:"دریافت رویدادها ناموفق بود."},{status:500});
 return NextResponse.json({events:data??[]},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:NextRequest) {
 const c=await resolveTenant(req); if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(!canCreateEvent(c.role))return NextResponse.json({error:"اجازه ثبت رویداد ندارید."},{status:403});
 const body:unknown=await req.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>, parsed=parseEvent(input); if(parsed.error || !parsed.value)return NextResponse.json({error:parsed.error ?? "اطلاعات رویداد معتبر نیست."},{status:400});
 const catalogue=await resolveSportCatalogueSelection(c.supabase,input.sport_catalogue_id,parsed.value.sportType); if(!catalogue.ok)return NextResponse.json({error:catalogue.error},{status:400});
 const v=parsed.value;
 const {data,error}=await c.supabase.from("sports_events").insert({tenant_id:c.tenantId,title:v.title,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,event_date:new Date(v.eventDate).toISOString(),location:v.location,registration_opens_at:v.opens?new Date(v.opens).toISOString():null,registration_closes_at:v.closes?new Date(v.closes).toISOString():null,registration_capacity:v.capacity,registration_instructions:v.instructions,is_public:v.isPublic,published_at:v.isPublic?new Date().toISOString():null,published_by:v.isPublic?c.user.id:null}).select("*").single();
 if(error)return NextResponse.json({error:"ثبت رویداد ناموفق بود."},{status:400});
 return NextResponse.json({event:data},{status:201,headers:{"Cache-Control":"private, no-store"}});
}
export async function PATCH(req:NextRequest) {
 const c=await resolveTenant(req); if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(c.role!=="owner"&&c.role!=="admin")return NextResponse.json({error:"فقط مدیر مجاز می‌تواند رویداد را اصلاح کند."},{status:403});
 const body:unknown=await req.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>; if(typeof input.id!=="string"||!UUID.test(input.id))return NextResponse.json({error:"شناسه رویداد معتبر نیست."},{status:400});
 if(input.action==="complete"){const {data,error}=await c.supabase.from("sports_events").update({status:"completed",change_reason:"ثبت اتمام رویداد از پنل مدیریت"}).eq("id",input.id).eq("tenant_id",c.tenantId).neq("status","cancelled").select("id,status").maybeSingle();if(error||!data)return NextResponse.json({error:"ثبت اتمام رویداد ناموفق بود."},{status:400});return NextResponse.json({event:data});}
 if(input.action==="cancel"){const {data,error}=await c.supabase.from("sports_events").update({status:"cancelled",change_reason:"لغو رویداد از پنل مدیریت"}).eq("id",input.id).eq("tenant_id",c.tenantId).select("id,status").maybeSingle();if(error||!data)return NextResponse.json({error:"لغو رویداد ناموفق بود."},{status:400});return NextResponse.json({event:data});}
 const {data:existing,error:existingError}=await c.supabase.from("sports_events")
  .select("title,sport_type,sport_catalogue_id,event_date,location,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions,is_public")
  .eq("id",input.id).eq("tenant_id",c.tenantId).maybeSingle();
 if(existingError||!existing)return NextResponse.json({error:"رویداد در سازمان فعال پیدا نشد."},{status:404});
 const mergedInput:Record<string,unknown>={...existing,...input};
 const parsed=parseEvent(mergedInput); if(parsed.error || !parsed.value)return NextResponse.json({error:parsed.error ?? "اطلاعات رویداد معتبر نیست."},{status:400});
 const catalogueId=Object.prototype.hasOwnProperty.call(input,"sport_catalogue_id")?input.sport_catalogue_id:existing.sport_catalogue_id;
 const catalogue=await resolveSportCatalogueSelection(c.supabase,catalogueId,parsed.value.sportType); if(!catalogue.ok)return NextResponse.json({error:catalogue.error},{status:400});
 const v=parsed.value;
 const {data,error}=await c.supabase.from("sports_events").update({title:v.title,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,event_date:new Date(v.eventDate).toISOString(),location:v.location,registration_opens_at:v.opens?new Date(v.opens).toISOString():null,registration_closes_at:v.closes?new Date(v.closes).toISOString():null,registration_capacity:v.capacity,registration_instructions:v.instructions,is_public:v.isPublic,published_at:v.isPublic?new Date().toISOString():null,published_by:v.isPublic?c.user.id:null,change_reason:"ویرایش رویداد از پنل مدیریت"}).eq("id",input.id).eq("tenant_id",c.tenantId).select("*").maybeSingle();
 if(error||!data)return NextResponse.json({error:"ویرایش رویداد ناموفق بود."},{status:400});
 return NextResponse.json({event:data},{headers:{"Cache-Control":"private, no-store"}});
}
