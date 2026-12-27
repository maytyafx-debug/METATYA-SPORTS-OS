import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { hasTenantCapability } from "@/lib/tenancy/permissions";
import { resolveCompetitionPaymentDecision } from "@/lib/competitions/registration-payment";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isMissingOptionalFeeColumns(error:{code?:string;message?:string}|null|undefined){return Boolean(error&&(error.code==="42703"||error.code==="PGRST204"||/registration_fee_(amount|currency)/i.test(error.message??"")));}

export async function GET(req:NextRequest){
 const c=await resolveTenant(req);if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(c.role==="owner"||c.role==="admin"){
  const {data,error}=await c.supabase.from("sports_competition_registrations").select("id,event_id,member_id,status,applicant_note,document_path,review_note,reviewed_at,created_at,sports_events(title,event_date),sports_members(full_name,membership_number,category)").eq("tenant_id",c.tenantId).order("created_at",{ascending:false});
  if(error)return NextResponse.json({error:"دریافت درخواست‌ها ناموفق بود."},{status:500});
  return NextResponse.json({registrations:data??[]},{headers:{"Cache-Control":"private, no-store"}});
 }
 if(!hasTenantCapability(c.role,"competitions:read"))return NextResponse.json({error:"اجازه مشاهده ثبت‌نام‌ها را ندارید."},{status:403});
 const {data:account,error:accountError}=await c.supabase.from("sports_member_accounts").select("member_id").eq("tenant_id",c.tenantId).eq("user_id",c.user.id).maybeSingle();
 if(accountError||!account)return NextResponse.json({error:"حساب ورزشکاری به پرونده عضویت متصل نیست؛ با مدیر سامانه تماس بگیرید."},{status:403});
 const [events,apps]=await Promise.all([
  c.supabase.from("sports_events").select("id,title,sport_type,event_date,location,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions").eq("tenant_id",c.tenantId).eq("is_public",true).eq("status","scheduled").order("event_date"),
  c.supabase.from("sports_competition_registrations").select("id,event_id,status,applicant_note,review_note,created_at").eq("tenant_id",c.tenantId).eq("member_id",account.member_id).order("created_at",{ascending:false})
 ]);
 if(events.error||apps.error)return NextResponse.json({error:"دریافت مسابقات یا سوابق ثبت‌نام ناموفق بود."},{status:500});
 return NextResponse.json({events:events.data??[],registrations:apps.data??[],member_id:account.member_id},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:NextRequest){
 const c=await resolveTenant(req);if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(!hasTenantCapability(c.role,"competitions:apply"))return NextResponse.json({error:"ثبت درخواست فقط از حساب فعال ورزشکار امکان‌پذیر است."},{status:403});
 const body:unknown=await req.json().catch(()=>null);if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>;if(typeof input.event_id!=="string"||!UUID.test(input.event_id))return NextResponse.json({error:"مسابقه انتخاب‌شده معتبر نیست."},{status:400});
 const note=typeof input.applicant_note==="string"?input.applicant_note.trim():"";if(note.length>2000)return NextResponse.json({error:"توضیحات بیش از حد مجاز است."},{status:400});
 const {data:account,error:accountError}=await c.supabase.from("sports_member_accounts").select("member_id").eq("tenant_id",c.tenantId).eq("user_id",c.user.id).maybeSingle();
 if(accountError||!account)return NextResponse.json({error:"حساب شما به پرونده ورزشکار متصل نیست."},{status:403});
 const {data:event,error:eventError}=await c.supabase.from("sports_events").select("id,registration_opens_at,registration_closes_at,registration_capacity,is_public,status").eq("id",input.event_id).eq("tenant_id",c.tenantId).maybeSingle();
 if(eventError||!event||!event.is_public||event.status!=="scheduled")return NextResponse.json({error:"مسابقه برای ثبت‌نام در دسترس نیست."},{status:404});
 const now=Date.now();if(event.registration_opens_at&&Date.parse(event.registration_opens_at)>now||event.registration_closes_at&&Date.parse(event.registration_closes_at)<now)return NextResponse.json({error:"مهلت ثبت‌نام این مسابقه فعال نیست."},{status:409});
 if(event.registration_capacity!==null){const {count,error:countError}=await c.supabase.from("sports_competition_registrations").select("id",{count:"exact",head:true}).eq("tenant_id",c.tenantId).eq("event_id",event.id).eq("status","approved");if(countError)return NextResponse.json({error:"بررسی ظرفیت ناموفق بود."},{status:500});if((count??0)>=event.registration_capacity)return NextResponse.json({error:"ظرفیت تأییدشده مسابقه تکمیل شده است."},{status:409});}
 const documentPath=typeof input.document_path==="string"?input.document_path:null;
 if(documentPath){
  const expectedPrefix=c.tenantId+"/"+account.member_id+"/"+event.id+"/";
  if(!documentPath.startsWith(expectedPrefix)||!documentPath.toLowerCase().endsWith(".pdf"))return NextResponse.json({error:"مسیر مدرک معتبر نیست."},{status:400});
  const {data:stored}=await c.supabase.storage.from("sports-competition-documents").list(c.tenantId+"/"+account.member_id+"/"+event.id,{search:documentPath.split("/").pop()});
  if(!stored?.some(file=>c.tenantId+"/"+account.member_id+"/"+event.id+"/"+file.name===documentPath))return NextResponse.json({error:"فایل بارگذاری‌شده پیدا نشد."},{status:400});
 }
 const {data,error}=await c.supabase.from("sports_competition_registrations").insert({tenant_id:c.tenantId,event_id:event.id,member_id:account.member_id,applicant_note:note||null,document_path:documentPath}).select("id,event_id,status,created_at").single();
 if(error)return NextResponse.json({error:error.code==="23505"?"برای این مسابقه قبلاً درخواست ثبت کرده‌اید.":"ثبت درخواست ناموفق بود."},{status:error.code==="23505"?409:400});
 return NextResponse.json({registration:data},{status:201,headers:{"Cache-Control":"private, no-store"}});
}
export async function PATCH(req:NextRequest){
 const c=await resolveTenant(req);if(!c.ok)return NextResponse.json({error:c.error},{status:c.status});
 if(!hasTenantCapability(c.role,"competitions:review"))return NextResponse.json({error:"اجازه بررسی درخواست‌ها را ندارید."},{status:403});
 const body:unknown=await req.json().catch(()=>null);if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>;if(typeof input.id!=="string"||!UUID.test(input.id)||!["approved","rejected"].includes(String(input.status)))return NextResponse.json({error:"شناسه یا تصمیم بررسی معتبر نیست."},{status:400});
 const note=typeof input.review_note==="string"?input.review_note.trim():"";if(note.length>2000)return NextResponse.json({error:"یادداشت بررسی بیش از حد مجاز است."},{status:400});
 const {data:existing,error:readError}=await c.supabase.from("sports_competition_registrations").select("id,status,event_id").eq("id",input.id).eq("tenant_id",c.tenantId).maybeSingle();
 if(readError||!existing)return NextResponse.json({error:"درخواست پیدا نشد."},{status:404});
 if(existing.status!=="pending")return NextResponse.json({error:"این درخواست قبلاً بررسی شده است."},{status:409});
 let paymentDecision: ReturnType<typeof resolveCompetitionPaymentDecision> | null = null;
 if(input.status==="approved"){
  const eventResult=await c.supabase.from("sports_events")
   .select("registration_capacity,registration_fee_amount,registration_fee_currency")
   .eq("id",existing.event_id).eq("tenant_id",c.tenantId).maybeSingle();
  let capacity:number|null=null;
  let feeAmount:number|string|null=null;
  let feeCurrency:string|null=null;
  if(eventResult.error&&isMissingOptionalFeeColumns(eventResult.error)){
   const fallback=await c.supabase.from("sports_events").select("registration_capacity")
    .eq("id",existing.event_id).eq("tenant_id",c.tenantId).maybeSingle();
   if(fallback.error)return NextResponse.json({error:"اطلاعات مسابقه برای بررسی تأیید در دسترس نیست."},{status:500});
   if(!fallback.data)return NextResponse.json({error:"مسابقه پیدا نشد."},{status:404});
   capacity=fallback.data.registration_capacity;
  }else{
   if(eventResult.error)return NextResponse.json({error:"اطلاعات مسابقه برای بررسی تأیید در دسترس نیست."},{status:500});
   if(!eventResult.data)return NextResponse.json({error:"مسابقه پیدا نشد."},{status:404});
   capacity=eventResult.data.registration_capacity;
   feeAmount=eventResult.data.registration_fee_amount;
   feeCurrency=eventResult.data.registration_fee_currency;
  }
  paymentDecision=resolveCompetitionPaymentDecision(feeAmount,feeCurrency);
  if(capacity!==null&&capacity!==undefined){
   const {count,error:countError}=await c.supabase.from("sports_competition_registrations")
    .select("id",{count:"exact",head:true}).eq("tenant_id",c.tenantId)
    .eq("event_id",existing.event_id).eq("status","approved");
   if(countError)return NextResponse.json({error:"بررسی ظرفیت مسابقه ناموفق بود."},{status:500});
   if((count??0)>=capacity)return NextResponse.json({error:"ظرفیت مسابقه تکمیل شده؛ تأیید جدید ممکن نیست."},{status:409});
  }
 }
 const {data,error}=await c.supabase.from("sports_competition_registrations")
  .update({status:input.status,review_note:note||null,reviewed_by:c.user.id,reviewed_at:new Date().toISOString()})
  .eq("id",input.id).eq("tenant_id",c.tenantId).eq("status","pending")
  .select("id,status,review_note,reviewed_at").maybeSingle();
 if(error||!data)return NextResponse.json({error:"ثبت نتیجه بررسی ناموفق بود."},{status:400});
 return NextResponse.json({
  registration:data,
  ...(paymentDecision ? {payment:paymentDecision} : {}),
 },{headers:{"Cache-Control":"private, no-store"}});
}
