import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canCreateEvent, canReadEvents } from "@/lib/tenancy/permissions";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isMissingOptionalFeeColumns(error:{code?:string;message?:string}|null|undefined){return Boolean(error&&(error.code==="42703"||error.code==="PGRST204"||/registration_fee_(amount|currency)/i.test(error.message??"")));}

function parseEvent(input:Record<string,unknown>) {
 const title=typeof input.title==="string"?input.title.trim():"";
 const eventDate=typeof input.event_date==="string"?input.event_date:"";
 const sportType=typeof input.sport_type==="string"?input.sport_type.trim():null;
 const location=typeof input.location==="string"?input.location.trim():null;
 const opens=typeof input.registration_opens_at==="string"&&input.registration_opens_at?input.registration_opens_at:null;
 const closes=typeof input.registration_closes_at==="string"&&input.registration_closes_at?input.registration_closes_at:null;
 const capacity=input.registration_capacity==null||input.registration_capacity===""?null:Number(input.registration_capacity);
 const instructions=typeof input.registration_instructions==="string"?input.registration_instructions.trim():null;
 const feeAmount=input.registration_fee_amount==null||input.registration_fee_amount===""?null:Number(input.registration_fee_amount);
 const feeCurrency=typeof input.registration_fee_currency==="string"&&input.registration_fee_currency.trim()?input.registration_fee_currency.trim().slice(0,12):null;
 if(title.length<2||title.length>200||!eventDate||Number.isNaN(Date.parse(eventDate))) return {error:"عنوان و تاریخ معتبر رویداد الزامی است."};
 if(location&&location.length>200||sportType&&sportType.length>100||instructions&&instructions.length>4000) return {error:"طول یکی از اطلاعات از حد مجاز بیشتر است."};
 if(capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>100000)) return {error:"ظرفیت ثبت‌نام معتبر نیست."};
 if(feeAmount!==null&&(!Number.isInteger(feeAmount)||feeAmount<1||feeAmount>1000000000000)) return {error:"هزینه ثبت‌نام معتبر نیست."};
 if((feeAmount===null)!==(feeCurrency===null)) return {error:"مبلغ و واحد پول هزینه ثبت‌نام باید همزمان وارد شوند."};
 if(opens&&Number.isNaN(Date.parse(opens))||closes&&Number.isNaN(Date.parse(closes))) return {error:"بازه ثبت‌نام معتبر نیست."};
 if(opens&&closes&&Date.parse(opens)>Date.parse(closes)) return {error:"زمان شروع ثبت‌نام باید قبل از پایان آن باشد."};
 return {value:{title,sportType,location,eventDate,opens,closes,capacity,instructions,feeAmount,feeCurrency,isPublic:input.is_public===true}};
}
export async function GET(req:NextRequest) {
 const c=await resolveTenant(req); if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(!canReadEvents(c.role))return NextResponse.json({error:"اجازه مشاهده رویدادها را ندارید."},{status:403});
 const baseColumns="id,title,sport_type,sport_catalogue_id,event_date,location,status,is_public,published_at,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions";
 const {data,error}=await c.supabase.from("sports_events").select(baseColumns+",registration_fee_amount,registration_fee_currency").eq("tenant_id",c.tenantId).order("event_date");
 if(error&&isMissingOptionalFeeColumns(error)){
  const fallback=await c.supabase.from("sports_events").select(baseColumns).eq("tenant_id",c.tenantId).order("event_date");
  if(fallback.error)return NextResponse.json({error:"دریافت رویدادها ناموفق بود."},{status:500});
  return NextResponse.json({events:(fallback.data??[]).map(event=>({...event,registration_fee_amount:null,registration_fee_currency:null}))},{headers:{"Cache-Control":"private, no-store"}});
 }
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
 const eventInsert={tenant_id:c.tenantId,title:v.title,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,event_date:new Date(v.eventDate).toISOString(),location:v.location,registration_opens_at:v.opens?new Date(v.opens).toISOString():null,registration_closes_at:v.closes?new Date(v.closes).toISOString():null,registration_capacity:v.capacity,registration_instructions:v.instructions,is_public:v.isPublic,published_at:v.isPublic?new Date().toISOString():null,published_by:v.isPublic?c.user.id:null};
 let {data,error}=await c.supabase.from("sports_events").insert({...eventInsert,registration_fee_amount:v.feeAmount,registration_fee_currency:v.feeCurrency}).select("*").single();
 if(error&&isMissingOptionalFeeColumns(error)&&v.feeAmount===null&&v.feeCurrency===null){
  const fallback=await c.supabase.from("sports_events").insert(eventInsert).select("*").single();
  data=fallback.data;error=fallback.error;
 }
 if(error){
  console.error("[sports-events] insert failed",{
   tenantId:c.tenantId,userId:c.user.id,code:error.code,message:error.message,details:error.details,hint:error.hint
  });
  const diagnostic=error.code==="42501"?"مجوز ثبت اطلاعات در پایگاه داده کامل نیست."
   :error.code==="23502"?"یکی از فیلدهای الزامی در پایگاه داده خالی است."
   :error.code==="23503"?"یکی از ارجاعات انتخاب‌شده معتبر نیست."
   :error.code==="23505"?"رکوردی با همین مشخصات قبلاً ثبت شده است."
   :error.code==="23514"?"یکی از مقادیر با محدودیت‌های تعریف‌شده سازگار نیست."
   :error.code==="42703"||error.code==="PGRST204"?"ساختار ستون‌های پایگاه داده با نسخه برنامه هماهنگ نیست."
   :"ذخیره در پایگاه داده ناموفق بود؛ کد خطا برای بررسی ثبت شد.";
  return NextResponse.json({error:diagnostic,diagnostic_code:error.code??"UNKNOWN"},{status:400});
 }
 return NextResponse.json({event:data},{status:201,headers:{"Cache-Control":"private, no-store"}});
}
export async function PATCH(req:NextRequest) {
 const c=await resolveTenant(req); if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(c.role!=="owner"&&c.role!=="admin")return NextResponse.json({error:"فقط مدیر مجاز می‌تواند رویداد را اصلاح کند."},{status:403});
 const body:unknown=await req.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>; if(typeof input.id!=="string"||!UUID.test(input.id))return NextResponse.json({error:"شناسه رویداد معتبر نیست."},{status:400});
 if(input.action==="complete"){const {data,error}=await c.supabase.from("sports_events").update({status:"completed"}).eq("id",input.id).eq("tenant_id",c.tenantId).neq("status","cancelled").select("id,status").maybeSingle();if(error||!data)return NextResponse.json({error:"ثبت اتمام رویداد ناموفق بود."},{status:400});return NextResponse.json({event:data});}
 if(input.action==="cancel"){const {data,error}=await c.supabase.from("sports_events").update({status:"cancelled"}).eq("id",input.id).eq("tenant_id",c.tenantId).select("id,status").maybeSingle();if(error||!data)return NextResponse.json({error:"لغو رویداد ناموفق بود."},{status:400});return NextResponse.json({event:data});}
 const parsed=parseEvent(input); if(parsed.error || !parsed.value)return NextResponse.json({error:parsed.error ?? "اطلاعات رویداد معتبر نیست."},{status:400});
 const catalogue=await resolveSportCatalogueSelection(c.supabase,input.sport_catalogue_id,parsed.value.sportType); if(!catalogue.ok)return NextResponse.json({error:catalogue.error},{status:400});
 const v=parsed.value;
 const eventUpdate={title:v.title,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,event_date:new Date(v.eventDate).toISOString(),location:v.location,registration_opens_at:v.opens?new Date(v.opens).toISOString():null,registration_closes_at:v.closes?new Date(v.closes).toISOString():null,registration_capacity:v.capacity,registration_instructions:v.instructions,is_public:v.isPublic,published_at:v.isPublic?new Date().toISOString():null,published_by:v.isPublic?c.user.id:null};
 let {data,error}=await c.supabase.from("sports_events").update({...eventUpdate,registration_fee_amount:v.feeAmount,registration_fee_currency:v.feeCurrency}).eq("id",input.id).eq("tenant_id",c.tenantId).select("*").maybeSingle();
 if(error&&isMissingOptionalFeeColumns(error)&&v.feeAmount===null&&v.feeCurrency===null){
  const fallback=await c.supabase.from("sports_events").update(eventUpdate).eq("id",input.id).eq("tenant_id",c.tenantId).select("*").maybeSingle();
  data=fallback.data;error=fallback.error;
 }
 if(error||!data)return NextResponse.json({error:"ویرایش رویداد ناموفق بود."},{status:400});
 return NextResponse.json({event:data},{headers:{"Cache-Control":"private, no-store"}});
}
