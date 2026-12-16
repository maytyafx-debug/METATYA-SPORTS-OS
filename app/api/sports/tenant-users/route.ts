import { NextRequest,NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
const ROLES=["owner","admin","registration_manager","content_manager","viewer","referee","coach","staff","member"] as const;
const STATUSES=["invited","active","suspended","left"] as const;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function contextFor(request:NextRequest){
 const c=await resolveTenant(request);
 if(!c.ok)return {response:NextResponse.json({error:c.error},{status:c.status,headers})};
 if(c.role!=="owner")return {response:NextResponse.json({error:"فقط مالک سازمان مجاز به مدیریت کاربران است."},{status:403,headers})};
 try{return {c,db:createSupabaseAdminClient()};}
 catch{return {response:NextResponse.json({error:"کلید امن سرویس روی سرور تنظیم نشده است."},{status:503,headers})};}
}
async function audit(db:ReturnType<typeof createSupabaseAdminClient>,row:Record<string,unknown>){
 const {error}=await db.from("sports_tenant_membership_audit").insert(row);
 return !error;
}
async function authUser(db:ReturnType<typeof createSupabaseAdminClient>,email:string){
 for(let page=1;page<=20;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});
  if(error)throw error;
  const u=data.users.find(x=>x.email?.toLowerCase()===email);
  if(u)return u;
  if(data.users.length<1000)return null;
 }
 throw new Error("User search limit exceeded");
}
export async function GET(req:NextRequest){
 const a=await contextFor(req);if("response"in a)return a.response;
 const {data,error}=await a.db.from("sports_tenant_memberships").select("id,user_id,role,status,created_at").eq("tenant_id",a.c.tenantId).order("created_at").limit(500);
 if(error)return NextResponse.json({error:"فهرست اعضا دریافت نشد."},{status:503,headers});
 const users=await Promise.all((data??[]).map(async m=>{const {data:u}=await a.db.auth.admin.getUserById(m.user_id);return {...m,email:u.user?.email??"ایمیل نامشخص"};}));
 return NextResponse.json({users},{headers});
}
export async function POST(req:NextRequest){
 const a=await contextFor(req);if("response"in a)return a.response;
 const body=await req.json().catch(()=>null);
 if(!body||typeof body.email!=="string"||typeof body.role!=="string")return NextResponse.json({error:"ایمیل و نقش الزامی است."},{status:400,headers});
 const email=body.email.trim().toLowerCase(),role=body.role;
 if(!EMAIL.test(email)||email.length>254||!ROLES.includes(role))return NextResponse.json({error:"ایمیل یا نقش معتبر نیست."},{status:400,headers});
 if(email===a.c.user.email?.toLowerCase())return NextResponse.json({error:"حساب مالک فعلی از قبل عضو سازمان است."},{status:409,headers});
 let user;try{user=await authUser(a.db,email);}catch{return NextResponse.json({error:"بررسی حساب کاربری ناموفق بود."},{status:503,headers});}
 let userId:string,inviteSent=false;
 if(user)userId=user.id;
 else{
  const origin=new URL(req.url),site=process.env.URL?new URL(process.env.URL):null;
  const trusted=site?.host===origin.host||(process.env.NODE_ENV!=="production"&&["localhost","127.0.0.1"].includes(origin.hostname));
  if(!trusted||(process.env.NODE_ENV==="production"&&origin.protocol!=="https:"))return NextResponse.json({error:"دامنه بازگشت امن دعوت در تنظیمات سرور تعریف نشده است."},{status:503,headers});
  const redirectTo=new URL("/portal/accept-invitation",origin.origin);redirectTo.searchParams.set("tenant",a.c.tenantId);
  const {data,error}=await a.db.auth.admin.inviteUserByEmail(email,{redirectTo:redirectTo.toString()});
  if(error||!data.user)return NextResponse.json({error:"ارسال دعوت ایمیلی ناموفق بود؛ تنظیمات ایمیل را بررسی کنید."},{status:502,headers});
  userId=data.user.id;inviteSent=true;
 }
 const {data:existing,error:lookup}=await a.db.from("sports_tenant_memberships").select("id").eq("tenant_id",a.c.tenantId).eq("user_id",userId).maybeSingle();
 if(lookup)return NextResponse.json({error:"بررسی عضویت قبلی ناموفق بود."},{status:503,headers});
 if(existing)return NextResponse.json({error:"این حساب قبلاً در سازمان ثبت شده است."},{status:409,headers});
 const {data:member,error}=await a.db.from("sports_tenant_memberships").insert({tenant_id:a.c.tenantId,user_id:userId,role,status:"invited"}).select("id,user_id,role,status,created_at").single();
 if(error||!member)return NextResponse.json({error:inviteSent?"دعوت ایمیلی ارسال شد اما ثبت عضویت ناموفق بود؛ دعوت تکراری نفرستید.":"ثبت عضویت ناموفق بود."},{status:503,headers});
 const auditRecorded=await audit(a.db,{tenant_id:a.c.tenantId,membership_id:member.id,actor_user_id:a.c.user.id,target_user_id:userId,action:"invited",new_role:role,new_status:"invited"});
 return NextResponse.json({membership:member,inviteSent,auditRecorded,message:inviteSent?"دعوت‌نامه ارسال شد؛ عضویت پس از تأیید ایمیل فعال می‌شود.":"حساب موجود به‌صورت دعوت‌شده اضافه شد."},{status:201,headers});
}
export async function PATCH(req:NextRequest){
 const a=await contextFor(req);if("response"in a)return a.response;
 const body=await req.json().catch(()=>null);
 if(!body||typeof body.id!=="string"||!UUID.test(body.id))return NextResponse.json({error:"شناسه عضویت معتبر نیست."},{status:400,headers});
 const {data:target,error:read}=await a.db.from("sports_tenant_memberships").select("id,user_id,role,status").eq("tenant_id",a.c.tenantId).eq("id",body.id).maybeSingle();
 if(read||!target)return NextResponse.json({error:"عضویت پیدا نشد."},{status:404,headers});
 if(target.user_id===a.c.user.id||target.role==="owner")return NextResponse.json({error:"تغییر یا لغو مالک از این بخش مجاز نیست."},{status:403,headers});
 const patch:Record<string,string>={};
 if(body.role!==undefined){if(typeof body.role!=="string"||!ROLES.includes(body.role))return NextResponse.json({error:"نقش نامعتبر است."},{status:400,headers});patch.role=body.role;}
 if(body.status!==undefined){if(typeof body.status!=="string"||!STATUSES.includes(body.status))return NextResponse.json({error:"وضعیت نامعتبر است."},{status:400,headers});patch.status=body.status;}
 if(!Object.keys(patch).length)return NextResponse.json({error:"تغییری ارسال نشده است."},{status:400,headers});
 const {data:updated,error}=await a.db.from("sports_tenant_memberships").update(patch).eq("tenant_id",a.c.tenantId).eq("id",target.id).eq("user_id",target.user_id).select("id,user_id,role,status").maybeSingle();
 if(error||!updated)return NextResponse.json({error:"ذخیره تغییرات ناموفق بود."},{status:503,headers});
 const action=patch.status==="suspended"?"suspended":patch.status==="left"?"access_revoked":patch.status==="active"?"reactivated":"role_changed";
 const auditRecorded=await audit(a.db,{tenant_id:a.c.tenantId,membership_id:target.id,actor_user_id:a.c.user.id,target_user_id:target.user_id,action,old_role:target.role,new_role:updated.role,old_status:target.status,new_status:updated.status});
 return NextResponse.json({membership:updated,auditRecorded},{headers});
}
