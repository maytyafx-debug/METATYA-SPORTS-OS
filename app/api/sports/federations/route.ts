import {NextRequest,NextResponse} from "next/server";
import {resolveTenant} from "@/lib/tenancy/resolve-tenant";
import {normalizeOfficialWebsiteUrl} from "@/lib/sports/federation-directory";
const noStore={"Cache-Control":"private, no-store"};
const managers=new Set(["owner","admin"]);
const types=new Set(["international_federation","continental_federation","national_federation","olympic_body","official_resource"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(error:string,status=400)=>NextResponse.json({error},{status,headers:noStore});
export async function GET(request:NextRequest){
 const c=await resolveTenant(request); if(!c.ok)return fail(c.error,c.status);
 const {data,error}=await c.supabase.from("sports_federation_directory").select("id,name,organization_type,sport_catalogue_id,country_region,description,website_url,verification_status,last_verified_at,is_active,created_at,updated_at").eq("is_active",true).order("organization_type").order("name").limit(500);
 if(error)return fail("دریافت فهرست مراجع ناموفق بود.",500);
 return NextResponse.json({entries:data??[]},{headers:noStore});
}
export async function POST(request:NextRequest){
 const c=await resolveTenant(request); if(!c.ok)return fail(c.error,c.status); if(!managers.has(c.role))return fail("فقط مالک یا مدیر سازمان مجاز است.",403);
 const body:unknown=await request.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body))return fail("ساختار اطلاعات معتبر نیست.");
 const x=body as Record<string,unknown>, name=typeof x.name==="string"?x.name.trim():"", type=typeof x.organization_type==="string"?x.organization_type:"";
 const country=typeof x.country_region==="string"&&x.country_region.trim()?x.country_region.trim():null;
 const description=typeof x.description==="string"&&x.description.trim()?x.description.trim():null;
 const url=normalizeOfficialWebsiteUrl(x.website_url), sport=x.sport_catalogue_id==null||x.sport_catalogue_id===""?null:x.sport_catalogue_id;
 if(name.length<2||name.length>180||!types.has(type)||(country!==null&&country.length>120)||(description!==null&&description.length>1500)||url===undefined||(sport!==null&&(typeof sport!=="string"||!UUID.test(sport))))return fail("نام، نوع مرجع، شناسه رشته یا نشانی HTTPS معتبر نیست.");
 const {data,error}=await c.supabase.from("sports_federation_directory").insert({name,organization_type:type,country_region:country,description,website_url:url,sport_catalogue_id:sport,verification_status:"unverified",created_by:c.user.id,updated_by:c.user.id}).select("id,name,organization_type,sport_catalogue_id,country_region,description,website_url,verification_status,last_verified_at,is_active,created_at,updated_at").single();
 if(error)return fail("ثبت مرجع رسمی انجام نشد؛ شناسه رشته و دسترسی را بررسی کنید.");
 return NextResponse.json({entry:data},{status:201,headers:noStore});
}
export async function PATCH(request:NextRequest){
 const c=await resolveTenant(request); if(!c.ok)return fail(c.error,c.status); if(!managers.has(c.role))return fail("فقط مالک یا مدیر سازمان مجاز است.",403);
 const body:unknown=await request.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body))return fail("ساختار اطلاعات معتبر نیست.");
 const x=body as Record<string,unknown>, id=x.id; if(typeof id!=="string"||!UUID.test(id))return fail("شناسه مرجع معتبر نیست.");
 const update:Record<string,unknown>={updated_by:c.user.id,updated_at:new Date().toISOString()};
 if(x.website_url!==undefined){const url=normalizeOfficialWebsiteUrl(x.website_url);if(url===undefined)return fail("نشانی سایت باید HTTPS معتبر یا خالی باشد.");update.website_url=url;update.verification_status="unverified";update.last_verified_at=null;}
 if(x.verification_status!==undefined){
  if(!["unverified","verified","needs_review"].includes(String(x.verification_status)))return fail("وضعیت بررسی معتبر نیست.");
  if(x.verification_status==="verified"){
   let currentUrl=typeof update.website_url==="string"?update.website_url:null;
   if(x.website_url===undefined){const {data}=await c.supabase.from("sports_federation_directory").select("website_url").eq("id",id).maybeSingle();currentUrl=data?.website_url??null;}
   if(!currentUrl)return fail("برای تأیید ابتدا نشانی رسمی HTTPS ثبت کنید.");
  }
  update.verification_status=x.verification_status;update.last_verified_at=x.verification_status==="verified"?new Date().toISOString():null;
 }
 const {data,error}=await c.supabase.from("sports_federation_directory").update(update).eq("id",id).select("id,name,organization_type,sport_catalogue_id,country_region,description,website_url,verification_status,last_verified_at,is_active,updated_at").maybeSingle();
 if(error)return fail("به‌روزرسانی مرجع رسمی ناموفق بود.");if(!data)return fail("مرجع رسمی پیدا نشد.",404);
 return NextResponse.json({entry:data},{headers:noStore});
}
