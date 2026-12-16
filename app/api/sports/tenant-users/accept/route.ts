import {NextRequest,NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");
 if(!origin)return NextResponse.json({error:"درخواست مبدأ معتبر ندارد."},{status:403,headers});
 try{if(new URL(origin).origin!==req.nextUrl.origin)return NextResponse.json({error:"درخواست مبدأ معتبر ندارد."},{status:403,headers});}
 catch{return NextResponse.json({error:"درخواست مبدأ معتبر ندارد."},{status:403,headers});}
 const tenantId=req.headers.get("x-tenant-id")?.trim()??"";
 if(!UUID.test(tenantId))return NextResponse.json({error:"شناسه سازمان معتبر نیست."},{status:400,headers});
 let sb:Awaited<ReturnType<typeof createSupabaseServerClient>>;
 let db:ReturnType<typeof createSupabaseAdminClient>;
 try{sb=await createSupabaseServerClient();db=createSupabaseAdminClient();}catch{return NextResponse.json({error:"سرویس امن پذیرش دعوت پیکربندی نشده است."},{status:503,headers});}
 const {data:{user},error:authError}=await sb.auth.getUser();
 if(authError||!user)return NextResponse.json({error:"ابتدا وارد حساب کاربری شوید."},{status:401,headers});
 if(!user.email_confirmed_at)return NextResponse.json({error:"ابتدا ایمیل حساب را تأیید کنید."},{status:403,headers});
 const {data:tenant,error:te}=await db.from("sports_tenants").select("id").eq("id",tenantId).eq("status","active").maybeSingle();
 if(te||!tenant)return NextResponse.json({error:"سازمان فعال پیدا نشد."},{status:404,headers});
 const {data:m,error:me}=await db.from("sports_tenant_memberships").select("id,role,status").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
 if(me)return NextResponse.json({error:"بررسی دعوت ناموفق بود."},{status:503,headers});
 if(!m||m.status!=="invited")return NextResponse.json({error:"دعوت معتبر برای این حساب پیدا نشد."},{status:403,headers});
 if(m.role==="member"){
  const {data:link,error:le}=await db.from("sports_member_accounts").select("member_id").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
  if(le)return NextResponse.json({error:"بررسی پرونده عضو ناموفق بود."},{status:503,headers});
  if(!link)return NextResponse.json({error:"پرونده ورزشکاری به این دعوت متصل نیست؛ مدیر سازمان باید ابتدا پرونده را متصل کند."},{status:409,headers});
  const {data:member,error:memberError}=await db.from("sports_members").select("id").eq("id",link.member_id).eq("tenant_id",tenantId).eq("status","active").maybeSingle();
  if(memberError||!member)return NextResponse.json({error:"پرونده عضو فعال نیست."},{status:409,headers});
 }
 const {data,error}=await db.rpc("manage_sports_tenant_membership",{
  p_action:"accept",p_tenant_id:tenantId,p_actor_user_id:user.id
 });
 if(error)return NextResponse.json({error:"پذیرش و فعال‌سازی دعوت انجام نشد."},{status:409,headers});
 return NextResponse.json({ok:true,role:data?.membership?.role??m.role},{headers});
}
