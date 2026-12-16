import { NextRequest,NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isAssignableTenantRole, type AssignableTenantRole } from "@/lib/tenancy/permissions";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
const STATUSES=["active","suspended","left"] as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function hasSameOrigin(request:NextRequest){
 const origin=request.headers.get("origin");
 if(!origin)return false;
 try{return new URL(origin).origin===request.nextUrl.origin;}catch{return false;}
}
function getSiteOrigin(request:NextRequest){
 const deployPrime=process.env.DEPLOY_PRIME_URL;
 if(deployPrime){
  try{const url=new URL(deployPrime);if(url.protocol==="https:")return url.origin;}catch{}
 }
 try{
  const current=new URL(request.nextUrl.origin);
  const siteName=process.env.SITE_NAME?.trim().toLowerCase();
  const primary=process.env.URL?new URL(process.env.URL):null;
  const hostname=current.hostname.toLowerCase();
  const isPrimary=primary?.hostname.toLowerCase()===hostname;
  const isNetlifyDeployHost=Boolean(siteName)&&(hostname===`${siteName}.netlify.app`||hostname.endsWith(`--${siteName}.netlify.app`));
  const isLocal=process.env.NODE_ENV!=="production"&&(hostname==="localhost"||hostname==="127.0.0.1");
  if(!isPrimary&&!isNetlifyDeployHost&&!isLocal)return null;
  if(process.env.NODE_ENV==="production"&&current.protocol!=="https:")return null;
  return current.origin;
 }catch{return null;}
}
async function contextFor(request:NextRequest){
 const c=await resolveTenant(request);
 if(!c.ok)return {response:NextResponse.json({error:c.error},{status:c.status,headers})};
 if(c.role!=="owner")return {response:NextResponse.json({error:"فقط مالک سازمان مجاز به مدیریت کاربران است."},{status:403,headers})};
 try{return {c,db:createSupabaseAdminClient()};}
 catch{return {response:NextResponse.json({error:"کلید امن سرویس روی سرور تنظیم نشده است."},{status:503,headers})};}
}
async function authUser(db:ReturnType<typeof createSupabaseAdminClient>,email:string){
 for(let page=1;page<=20;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});
  if(error)throw error;
  const found=data.users.find(x=>x.email?.toLowerCase()===email);
  if(found)return found;
  if(data.users.length<1000)return null;
 }
 throw new Error("User search limit exceeded");
}
export async function GET(req:NextRequest){
 const a=await contextFor(req);if("response"in a)return a.response;
 const {data:memberships,error}=await a.db.from("sports_tenant_memberships")
  .select("id,user_id,role,status,created_at").eq("tenant_id",a.c.tenantId).order("created_at").limit(500);
 if(error)return NextResponse.json({error:"فهرست اعضا دریافت نشد."},{status:503,headers});
 const wanted=new Set((memberships??[]).map(m=>m.user_id));
 const emailById=new Map<string,string>();
 for(let page=1;page<=20&&wanted.size;page++){
  const {data,error:userError}=await a.db.auth.admin.listUsers({page,perPage:1000});
  if(userError)return NextResponse.json({error:"دریافت ایمیل اعضا ناموفق بود."},{status:503,headers});
  for(const u of data.users){if(wanted.has(u.id)){emailById.set(u.id,u.email??"ایمیل نامشخص");wanted.delete(u.id);}}
  if(data.users.length<1000)break;
 }
 const users=(memberships??[]).map(m=>({...m,email:emailById.get(m.user_id)??"ایمیل نامشخص"}));
 const [membersResult,linksResult]=await Promise.all([
  a.db.from("sports_members").select("id,full_name,sport_type").eq("tenant_id",a.c.tenantId).eq("status","active").order("full_name").limit(500),
  a.db.from("sports_member_accounts").select("member_id").eq("tenant_id",a.c.tenantId)
 ]);
 if(membersResult.error||linksResult.error)return NextResponse.json({error:"فهرست پرونده‌های قابل اتصال دریافت نشد."},{status:503,headers});
 const linked=new Set((linksResult.data??[]).map(x=>x.member_id));
 const availableMembers=(membersResult.data??[]).filter(m=>!linked.has(m.id));
 return NextResponse.json({users,availableMembers},{headers});
}
export async function POST(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:"درخواست مبدأ معتبر ندارد."},{status:403,headers});
 const a=await contextFor(req);if("response"in a)return a.response;
 const body=await req.json().catch(()=>null);
 if(!body||typeof body.email!=="string"||!isAssignableTenantRole(body.role))return NextResponse.json({error:"ایمیل معتبر و یک نقش قابل‌اختصاص الزامی است. انتقال مالکیت از این بخش انجام نمی‌شود."},{status:400,headers});
 const email=body.email.trim().toLowerCase(),role:AssignableTenantRole=body.role;
 const memberId=typeof body.member_id==="string"&&UUID.test(body.member_id)?body.member_id:null;
 if((role==="member"&&!memberId)||(role!=="member"&&body.member_id!==undefined))return NextResponse.json({error:"برای نقش عضو، انتخاب پرونده فعال الزامی است؛ برای سایر نقش‌ها پرونده انتخاب نکنید."},{status:400,headers});
 if(!EMAIL.test(email)||email.length>254)return NextResponse.json({error:"ایمیل معتبر نیست."},{status:400,headers});
 if(email===a.c.user.email?.toLowerCase())return NextResponse.json({error:"حساب مالک فعلی از قبل عضو سازمان است."},{status:409,headers});
 const siteOrigin=getSiteOrigin(req);
 if(!siteOrigin)return NextResponse.json({error:"آدرس امن سایت در متغیر DEPLOY_PRIME_URL، URL یا NEXT_PUBLIC_SITE_URL تنظیم نشده است."},{status:503,headers});
 let user:Awaited<ReturnType<typeof authUser>>;
 try{user=await authUser(a.db,email);}catch{return NextResponse.json({error:"بررسی حساب کاربری ناموفق بود."},{status:503,headers});}
 let userId:string,inviteSent=false;
 if(user){
  userId=user.id;
  const {data:existing,error:lookup}=await a.db.from("sports_tenant_memberships").select("id").eq("tenant_id",a.c.tenantId).eq("user_id",userId).maybeSingle();
  if(lookup)return NextResponse.json({error:"بررسی عضویت قبلی ناموفق بود."},{status:503,headers});
  if(existing)return NextResponse.json({error:"این حساب قبلاً در سازمان ثبت شده است."},{status:409,headers});
 }else{
  const redirectTo=new URL("/portal/accept-invitation",siteOrigin);redirectTo.searchParams.set("tenant",a.c.tenantId);
  const {data,error}=await a.db.auth.admin.inviteUserByEmail(email,{redirectTo:redirectTo.toString()});
  if(error||!data.user)return NextResponse.json({error:"ارسال دعوت ایمیلی ناموفق بود؛ تنظیمات ایمیل و دامنه بازگشت را بررسی کنید."},{status:502,headers});
  userId=data.user.id;inviteSent=true;
 }
 const {data,error}=await a.db.rpc("manage_sports_tenant_membership",{
  p_action:role==="member"?"invite_member":"invite",p_tenant_id:a.c.tenantId,p_actor_user_id:a.c.user.id,
  p_target_user_id:userId,p_role:role,p_member_id:memberId
 });
 if(error)return NextResponse.json({error:inviteSent?"ایمیل دعوت ارسال شد اما ثبت امن عضویت/اتصال پرونده ناموفق بود؛ دعوت را دوباره نفرستید و وضعیت را بررسی کنید.":"ثبت دعوت عضویت ناموفق بود."},{status:503,headers});
 const acceptanceUrl=new URL("/portal/accept-invitation",siteOrigin);acceptanceUrl.searchParams.set("tenant",a.c.tenantId);
 return NextResponse.json({
  membership:data?.membership??null,inviteSent,acceptanceUrl:acceptanceUrl.toString(),
  message:inviteSent?"دعوت‌نامه ایمیلی ارسال شد؛ کاربر پس از تأیید ایمیل و پذیرش دعوت فعال می‌شود.":"حساب موجود اضافه شد؛ پیوند پذیرش را برای کاربر ارسال کنید تا پس از ورود به حساب خود دعوت را بپذیرد."
 },{status:201,headers});
}
export async function PATCH(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:"درخواست مبدأ معتبر ندارد."},{status:403,headers});
 const a=await contextFor(req);if("response"in a)return a.response;
 const body=await req.json().catch(()=>null);
 if(!body||typeof body.id!=="string"||!UUID.test(body.id))return NextResponse.json({error:"شناسه عضویت معتبر نیست."},{status:400,headers});
 const roleProvided=body.role!==undefined,statusProvided=body.status!==undefined;
 if(!roleProvided&&!statusProvided)return NextResponse.json({error:"تغییری ارسال نشده است."},{status:400,headers});
 if(roleProvided&&!isAssignableTenantRole(body.role))return NextResponse.json({error:"نقش نامعتبر است؛ مالکیت از این بخش قابل انتقال نیست."},{status:400,headers});
 if(statusProvided&&(typeof body.status!=="string"||!STATUSES.includes(body.status)))return NextResponse.json({error:"وضعیت نامعتبر است."},{status:400,headers});
 const {data,error}=await a.db.rpc("manage_sports_tenant_membership",{
  p_action:"update",p_tenant_id:a.c.tenantId,p_actor_user_id:a.c.user.id,
  p_membership_id:body.id,p_role:roleProvided?body.role:null,p_status:statusProvided?body.status:null
 });
 if(error)return NextResponse.json({error:"ذخیره تغییر دسترسی انجام نشد؛ ممکن است نقش یا وضعیت در این مرحله مجاز نباشد."},{status:409,headers});
 return NextResponse.json({membership:data?.membership??data},{headers});
}
