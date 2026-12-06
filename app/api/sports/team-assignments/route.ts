import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const roles = new Set(["head_coach", "assistant_coach", "team_manager", "medical_staff", "technical_staff"]);
function fail(error: string, status=400) { return NextResponse.json({ error }, { status, headers: noStore }); }

export async function GET(request: NextRequest) {
  const c = await resolveTenant(request);
  if (!c.ok) return fail(c.error, c.status);
  if (!managers.has(c.role)) return fail("دسترسی مدیریت تیم‌ها فقط برای مدیر و مالک مجاز است.", 403);
  const [teams, assignments, members] = await Promise.all([
    c.supabase.from("sports_teams").select("id,name,sport_catalogue_id,gender,age_group,season,status,created_at").eq("tenant_id",c.tenantId).order("name"),
    c.supabase.from("sports_team_assignments").select("id,team_id,member_id,role,starts_on,ends_on,status,notes,created_at").eq("tenant_id",c.tenantId).order("starts_on",{ascending:false}).limit(500),
    c.supabase.from("sports_members").select("id,full_name,membership_number,status").eq("tenant_id",c.tenantId).eq("status","active").order("full_name").limit(1000),
  ]);
  if (teams.error || assignments.error || members.error) return fail("دریافت اطلاعات تیم و مسئولیت‌ها ناموفق بود.",500);
  const {data:roster,error:rosterError}=await c.supabase.from("sports_team_members").select("id,team_id,member_id,starts_on,ends_on,status,created_at").eq("tenant_id",c.tenantId).order("starts_on",{ascending:false}).limit(2000);\n  if(rosterError) return fail("دریافت فهرست اعضای تیم ناموفق بود.",500);\n  const ids=[...new Set((assignments.data??[]).map(x=>x.member_id))];
  const {data:profiles,error:profileError}=ids.length
    ? await c.supabase.from("sports_coach_profiles").select("member_id,professional_status").eq("tenant_id",c.tenantId).in("member_id",ids)
    : {data:[],error:null};
  if(profileError) return fail("دریافت وضعیت صلاحیت مربیان ناموفق بود.",500);
  const names=new Map((members.data??[]).map(x=>[x.id,x.full_name]));
  return NextResponse.json({teams:teams.data??[],assignments:(assignments.data??[]).map(x=>({...x,member_name:names.get(x.member_id)??"عضو نامشخص"})),members:members.data??[],coaches:profiles??[],roster:roster??[]},{headers:noStore});
}

export async function POST(request: NextRequest) {
  const c=await resolveTenant(request);
  if(!c.ok) return fail(c.error,c.status);
  if(!managers.has(c.role)) return fail("فقط مدیر یا مالک می‌تواند تیم یا مسئولیت ثبت کند.",403);
  const body:unknown=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body)) return fail("ساختار درخواست معتبر نیست.");
  const b=body as Record<string,unknown>;
  if(b.action==="create_team"){
    const name=typeof b.name==="string"?b.name.trim():"";
    if(name.length<2||name.length>140||typeof b.sport_catalogue_id!=="string"||!UUID.test(b.sport_catalogue_id))
      return fail("نام تیم و رشته معتبر الزامی است.");
    const gender=["women","men","mixed"].includes(String(b.gender))?String(b.gender):"mixed";
    const {data:sport,error:sportError}=await c.supabase.from("sports_catalogue").select("id").eq("id",b.sport_catalogue_id).eq("kind","sport").eq("status","active").maybeSingle();
    if(sportError||!sport) return fail("رشته انتخاب‌شده معتبر یا فعال نیست.");
    const {data,error}=await c.supabase.from("sports_teams").insert({tenant_id:c.tenantId,sport_catalogue_id:b.sport_catalogue_id,name,gender,age_group:typeof b.age_group==="string"?b.age_group.trim().slice(0,50)||null:null,season:typeof b.season==="string"?b.season.trim().slice(0,30)||null:null,created_by:c.user.id})
      .select("id,name,sport_catalogue_id,gender,age_group,season,status").single();
    if(error) return fail("ثبت تیم انجام نشد.");
    return NextResponse.json({team:data},{status:201,headers:noStore});
  }
  if(b.action==="add_team_member"){
    if(typeof b.team_id!=="string"||!UUID.test(b.team_id)||typeof b.member_id!=="string"||!UUID.test(b.member_id))
      return fail("تیم و ورزشکار معتبر الزامی است.");
    const starts=typeof b.starts_on==="string"?b.starts_on:new Date().toISOString().slice(0,10);
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(starts)) return fail("تاریخ شروع عضویت تیم معتبر نیست.");
    const {data:team,error:teamError}=await c.supabase.from("sports_teams").select("id").eq("id",b.team_id).eq("tenant_id",c.tenantId).eq("status","active").maybeSingle();
    const {data:member,error:memberError}=await c.supabase.from("sports_members").select("id").eq("id",b.member_id).eq("tenant_id",c.tenantId).eq("status","active").maybeSingle();
    if(teamError||memberError||!team||!member) return fail("تیم یا ورزشکار فعال در سازمان پیدا نشد.",404);
    const {data,error}=await c.supabase.from("sports_team_members").insert({tenant_id:c.tenantId,team_id:b.team_id,member_id:b.member_id,starts_on:starts,assigned_by:c.user.id})
      .select("id,team_id,member_id,starts_on,status").single();
    if(error) return fail("افزودن ورزشکار به تیم انجام نشد؛ عضویت تکراری یا تاریخ را بررسی کنید.",409);
    return NextResponse.json({roster_entry:data},{status:201,headers:noStore});
  }
  if(b.action==="assign"){
    if(typeof b.team_id!=="string"||!UUID.test(b.team_id)||typeof b.member_id!=="string"||!UUID.test(b.member_id)||typeof b.role!=="string"||!roles.has(b.role))
      return fail("تیم، عضو و نوع مسئولیت معتبر الزامی است.");
    const starts=typeof b.starts_on==="string"?b.starts_on:new Date().toISOString().slice(0,10);
    const ends=b.ends_on==null||b.ends_on===""?null:b.ends_on;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(starts)||(ends!==null&&(typeof ends!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(ends)||ends<starts)))
      return fail("بازه زمانی مسئولیت معتبر نیست.");
    const {data,error}=await c.supabase.from("sports_team_assignments").insert({tenant_id:c.tenantId,team_id:b.team_id,member_id:b.member_id,role:b.role,starts_on:starts,ends_on:ends,notes:typeof b.notes==="string"?b.notes.trim().slice(0,1000)||null:null,assigned_by:c.user.id})
      .select("id,team_id,member_id,role,starts_on,ends_on,status,created_at").single();
    if(error) return fail("ثبت مسئولیت انجام نشد؛ عضویت، صلاحیت مربی و تداخل سوابق بررسی شود.",409);
    return NextResponse.json({assignment:data},{status:201,headers:noStore});
  }
  return fail("نوع عملیات شناخته‌شده نیست.");
}

export async function PATCH(request: NextRequest) {
  const c=await resolveTenant(request);
  if(!c.ok) return fail(c.error,c.status);
  if(!managers.has(c.role)) return fail("فقط مدیر یا مالک می‌تواند مسئولیت را خاتمه دهد.",403);
  const body:unknown=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body)) return fail("ساختار درخواست معتبر نیست.");
  const b=body as Record<string,unknown>;
  if(typeof b.id!=="string"||!UUID.test(b.id)||typeof b.ends_on!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.ends_on))
    return fail("شناسه و تاریخ خاتمه معتبر الزامی است.");
  const {data,error}=await c.supabase.from("sports_team_assignments").update({ends_on:b.ends_on,status:"ended"}).eq("id",b.id).eq("tenant_id",c.tenantId).eq("status","active")
    .select("id,status,ends_on").maybeSingle();
  if(error) return fail("خاتمه مسئولیت انجام نشد.",409);
  if(!data) return fail("مسئولیت فعال پیدا نشد.",404);
  return NextResponse.json({assignment:data},{headers:noStore});
}
