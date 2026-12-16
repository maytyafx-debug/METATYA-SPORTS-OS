import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مدیریت فهرست عمومی را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const { data, error } = await context.supabase.from("sports_public_directory")
    .select("id,entry_type,name,sport_type,sport_catalogue_id,city,public_address,public_phone,website_url,description,is_public,published_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت فهرست مراکز ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ entries: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const entryType = input.entry_type;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
  const address = typeof input.public_address === "string" ? input.public_address.trim() : null;
  const phone = typeof input.public_phone === "string" ? input.public_phone.trim() : null;
  const website = typeof input.website_url === "string" && input.website_url.trim() ? input.website_url.trim() : null;
  const description = typeof input.description === "string" ? input.description.trim() : null;
  if ((entryType !== "club" && entryType !== "facility") || name.length < 2 || name.length > 180 ||
      city.length < 2 || city.length > 100 || (sportType && sportType.length > 100) ||
      (address && address.length > 500) || (phone && phone.length > 30) ||
      (description && description.length > 3000) ||
      (website && (!/^https?:\/\//i.test(website) || website.length > 500))) {
    return NextResponse.json({ error: "نوع، نام، شهر یا اطلاعات تماس معتبر نیست." }, { status: 400, headers: noStore });
  }
  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_public_directory").insert({
    tenant_id: context.tenantId, entry_type: entryType, name, city, sport_type: catalogue.label, sport_catalogue_id: catalogue.id,
    public_address: address, public_phone: phone, website_url: website, description,
    created_by: context.user.id,
  }).select("id,entry_type,name,city,is_public,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت مرکز یا باشگاه ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ entry: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !uuid.test(input.id)) return NextResponse.json({error:"شناسه مورد معتبر نیست."},{status:400,headers:noStore});
  if(input.action==="update"){
    const entryType=input.entry_type, name=typeof input.name==="string"?input.name.trim():"", city=typeof input.city==="string"?input.city.trim():"";
    const sportType=typeof input.sport_type==="string"?input.sport_type.trim():null, address=typeof input.public_address==="string"?input.public_address.trim():null;
    const phone=typeof input.public_phone==="string"?input.public_phone.trim():null, website=typeof input.website_url==="string"&&input.website_url.trim()?input.website_url.trim():null;
    const description=typeof input.description==="string"?input.description.trim():null;
    if((entryType!=="club"&&entryType!=="facility")||name.length<2||name.length>180||city.length<2||city.length>100||(sportType&&sportType.length>100)||(address&&address.length>500)||(phone&&phone.length>30)||(description&&description.length>3000)||(website&&(!/^https?:\/\//i.test(website)||website.length>500))) return NextResponse.json({error:"اطلاعات اصلاح مورد معتبر نیست."},{status:400,headers:noStore});
    const catalogue=await resolveSportCatalogueSelection(context.supabase,input.sport_catalogue_id,sportType); if(!catalogue.ok) return NextResponse.json({error:catalogue.error},{status:400,headers:noStore});
    const {data,error}=await context.supabase.from("sports_public_directory").update({entry_type:entryType,name,city,sport_type:catalogue.label,sport_catalogue_id:catalogue.id,public_address:address,public_phone:phone,website_url:website,description}).eq("id",input.id).eq("tenant_id",context.tenantId).select("id,name,is_public").maybeSingle();
    if(error) return NextResponse.json({error:"اصلاح اطلاعات انجام نشد."},{status:400,headers:noStore}); if(!data) return NextResponse.json({error:"مورد پیدا نشد."},{status:404,headers:noStore});
    return NextResponse.json({entry:data},{headers:noStore});
  }
  if(typeof input.publish!=="boolean") return NextResponse.json({error:"فرمان انتشار معتبر نیست."},{status:400,headers:noStore});
  const update=input.publish?{is_public:true,published_at:new Date().toISOString(),published_by:context.user.id}:{is_public:false,published_at:null,published_by:null};
  const { data, error } = await context.supabase.from("sports_public_directory").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId)
    .select("id,is_public,published_at").maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "مورد موردنظر در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ publication: data }, { headers: noStore });
}

export async function DELETE(request: NextRequest) {
 const result=await managerContext(request); if(!result.context) return result.response!;
 const id=request.nextUrl.searchParams.get("id"); if(!id||!uuid.test(id)) return NextResponse.json({error:"شناسه مورد معتبر نیست."},{status:400,headers:noStore});
 const {data,error}=await result.context.supabase.from("sports_public_directory").delete().eq("id",id).eq("tenant_id",result.context.tenantId).eq("is_public",false).select("id").maybeSingle();
 if(error) return NextResponse.json({error:"حذف پیش‌نویس انجام نشد."},{status:400,headers:noStore});
 if(!data) return NextResponse.json({error:"فقط پیش‌نویس خصوصی قابل حذف است؛ ابتدا انتشار را لغو کنید."},{status:409,headers:noStore});
 return NextResponse.json({deleted:true},{headers:noStore});
}
