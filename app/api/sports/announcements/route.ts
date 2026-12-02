import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const categories = new Set(["news", "notice", "general"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مدیریت اطلاعیه‌ها را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const { data, error } = await context.supabase.from("sports_public_announcements")
    .select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت اطلاعیه‌ها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ announcements: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (result.response) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  const content = typeof input.body === "string" ? input.body.trim() : "";
  const category = typeof input.category === "string" ? input.category : "general";
  const startsAt = input.starts_at == null || input.starts_at === "" ? null : String(input.starts_at);
  const expiresAt = input.expires_at == null || input.expires_at === "" ? null : String(input.expires_at);
  if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 ||
      content.length < 3 || content.length > 12000 || !categories.has(category) ||
      (startsAt !== null && Number.isNaN(Date.parse(startsAt))) ||
      (expiresAt !== null && Number.isNaN(Date.parse(expiresAt))) ||
      (startsAt !== null && expiresAt !== null && Date.parse(expiresAt) <= Date.parse(startsAt))) {
    return NextResponse.json({ error: "عنوان، خلاصه، متن، دسته یا بازه زمانی معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_public_announcements").insert({
    tenant_id: context.tenantId, title, summary, body: content, category,
    starts_at: startsAt ? new Date(startsAt).toISOString() : null,
    expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
    created_by: context.user.id,
  }).select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت اطلاعیه انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ announcement: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (result.response) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !uuid.test(input.id)) return NextResponse.json({error:"شناسه محتوا معتبر نیست."},{status:400,headers:noStore});
  if(input.action==="update"){
    const title=typeof input.title==="string"?input.title.trim():"", summary=typeof input.summary==="string"?input.summary.trim():"", content=typeof input.body==="string"?input.body.trim():"";
    const category=typeof input.category==="string"?input.category:"general";
    const startsAt=input.starts_at==null||input.starts_at===""?null:String(input.starts_at), expiresAt=input.expires_at==null||input.expires_at===""?null:String(input.expires_at);
    if(title.length<3||title.length>200||summary.length<3||summary.length>500||content.length<3||content.length>12000||!categories.has(category)||(startsAt&&Number.isNaN(Date.parse(startsAt)))||(expiresAt&&Number.isNaN(Date.parse(expiresAt)))||(startsAt&&expiresAt&&Date.parse(expiresAt)<=Date.parse(startsAt))) return NextResponse.json({error:"اطلاعات اصلاح محتوا معتبر نیست."},{status:400,headers:noStore});
    const {data,error}=await context.supabase.from("sports_public_announcements").update({title,summary,body:content,category,starts_at:startsAt?new Date(startsAt).toISOString():null,expires_at:expiresAt?new Date(expiresAt).toISOString():null}).eq("id",input.id).eq("tenant_id",context.tenantId).select("id,title,is_public").maybeSingle();
    if(error) return NextResponse.json({error:"اصلاح محتوا انجام نشد."},{status:400,headers:noStore}); if(!data) return NextResponse.json({error:"محتوا پیدا نشد."},{status:404,headers:noStore});
    return NextResponse.json({announcement:data},{headers:noStore});
  }
  if(typeof input.publish!=="boolean") return NextResponse.json({error:"فرمان انتشار معتبر نیست."},{status:400,headers:noStore});
  const update=input.publish?{is_public:true,published_at:new Date().toISOString(),published_by:context.user.id}:{is_public:false,published_at:null,published_by:null};
  const { data, error } = await context.supabase.from("sports_public_announcements").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId)
    .select("id,is_public,published_at").maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار ناموفق بود." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "اطلاعیه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ publication: data }, { headers: noStore });
}

export async function DELETE(request: NextRequest) {
 const result=await managerContext(request); if(!result.context) return result.response!;
 const id=request.nextUrl.searchParams.get("id"); if(!id||!uuid.test(id)) return NextResponse.json({error:"شناسه محتوا معتبر نیست."},{status:400,headers:noStore});
 const {data,error}=await result.context.supabase.from("sports_public_announcements").delete().eq("id",id).eq("tenant_id",result.context.tenantId).eq("is_public",false).select("id").maybeSingle();
 if(error) return NextResponse.json({error:"حذف پیش‌نویس انجام نشد."},{status:400,headers:noStore});
 if(!data) return NextResponse.json({error:"فقط پیش‌نویس خصوصی قابل حذف است؛ ابتدا انتشار را لغو کنید."},{status:409,headers:noStore});
 return NextResponse.json({deleted:true},{headers:noStore});
}
