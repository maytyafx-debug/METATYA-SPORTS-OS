import {NextRequest,NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(req:NextRequest){
 const tenantId=req.headers.get("x-tenant-id")?.trim()??"";
 if(!UUID.test(tenantId))return NextResponse.json({error:"شناسه سازمان معتبر نیست."},{status:400,headers});
 let sb,db;try{sb=await createSupabaseServerClient();db=createSupabaseAdminClient();}catch{return NextResponse.json({error:"سرویس امن پذیرش دعوت پیکربندی نشده است."},{status:503,headers});}
 const {data:{user},error:authError}=await sb.auth.getUser();
 if(authError||!user)return NextResponse.json({error:"ابتدا وارد حساب کاربری شوید."},{status:401,headers});
 if(!user.email_confirmed_at)return NextResponse.json({error:"ابتدا ایمیل حساب را تأیید کنید."},{status:403,headers});
 const {data:tenant,error:te}=await db.from("sports_tenants").select("id").eq("id",tenantId).eq("status","active").maybeSingle();
 if(te||!tenant)return NextResponse.json({error:"سازمان فعال پیدا نشد."},{status:404,headers});
 const {data:m,error:me}=await db.from("sports_tenant_memberships").select("id,role,status").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
 if(me)return NextResponse.json({error:"بررسی دعوت ناموفق بود."},{status:503,headers});
 if(!m||!["invited","active"].includes(m.status))return NextResponse.json({error:"دعوت معتبر برای این حساب پیدا نشد."},{status:403,headers});
 if(m.status==="active")return NextResponse.json({ok:true,already_active:true,role:m.role},{headers});
 if(m.role==="member"){
  const {data:link,error:le}=await db.from("sports_member_accounts").select("member_id").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
  if(le)return NextResponse.json({error:"بررسی پرونده عضو ناموفق بود."},{status:503,headers});
  if(!link)return NextResponse.json({error:"پرونده ورزشکاری به این دعوت متصل نیست؛ مدیر سازمان باید ابتدا پرونده را متصل کند."},{status:409,headers});
  const {data:member,error:memberError}=await db.from("sports_members").select("id").eq("id",link.member_id).eq("tenant_id",tenantId).eq("status","active").maybeSingle();
  if(memberError||!member)return NextResponse.json({error:"پرونده عضو فعال نیست."},{status:409,headers});
 }
 const {data:activated,error}=await db.from("sports_tenant_memberships").update({status:"active"}).eq("id",m.id).eq("tenant_id",tenantId).eq("user_id",user.id).eq("status","invited").select("id,role,status").maybeSingle();
 if(error||!activated)return NextResponse.json({error:"فعال‌سازی عضویت ناموفق بود."},{status:503,headers});
 const {error:auditError}=await db.from("sports_tenant_membership_audit").insert({tenant_id:tenantId,membership_id:m.id,actor_user_id:user.id,target_user_id:user.id,action:"reactivated",old_role:m.role,new_role:activated.role,old_status:"invited",new_status:"active"});
 return NextResponse.json({ok:true,role:activated.role,auditRecorded:!auditError},{headers});
}
