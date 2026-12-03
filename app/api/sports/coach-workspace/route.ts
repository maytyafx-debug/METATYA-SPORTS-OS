import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!["coach", "staff"].includes(context.role)) {
    return fail("این فضای کاری فقط برای مربی و کارکنان سازمان است.", 403);
  }

  const { data: link, error: linkError } = await context.supabase
    .from("sports_member_accounts").select("member_id")
    .eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  if (linkError) return fail("بررسی اتصال حساب به پرونده سازمانی ناموفق بود.", 500);
  if (!link) return fail("حساب شما هنوز به پرونده سازمانی متصل نشده است؛ با مدیر سازمان تماس بگیرید.", 404);

  const { data: assignments, error: assignmentError } = await context.supabase
    .from("sports_team_assignments")
    .select("id,team_id,role,starts_on,ends_on,status,notes")
    .eq("tenant_id", context.tenantId).eq("member_id", link.member_id)
    .eq("status", "active").lte("starts_on", new Date().toISOString().slice(0, 10))
    .or("ends_on.is.null,ends_on.gte." + new Date().toISOString().slice(0, 10))
    .order("starts_on", { ascending: false });
  if (assignmentError) return fail("دریافت مسئولیت‌های فعال ناموفق بود.", 500);

  const teamIds = [...new Set((assignments ?? []).map((item) => item.team_id))];
  const { data: teams, error: teamsError } = teamIds.length
    ? await context.supabase.from("sports_teams")
      .select("id,name,sport_catalogue_id,gender,age_group,season")
      .eq("tenant_id", context.tenantId).in("id", teamIds)
    : { data: [], error: null };
  if (teamsError) return fail("دریافت تیم‌های مرتبط ناموفق بود.", 500);

  let sessions: unknown[] = [];
  if (context.role === "coach") {
    const { data, error } = await context.supabase.from("sports_training_sessions")
      .select("id,title,sport_catalogue_id,starts_at,ends_at,location,status,notes")
      .eq("tenant_id", context.tenantId).eq("coach_member_id", link.member_id)
      .order("starts_at", { ascending: false }).limit(200);
    if (error) return fail("دریافت جلسات تمرین تخصیص‌یافته ناموفق بود.", 500);
    sessions = data ?? [];
  }

  return NextResponse.json({
    member_id: link.member_id,
    assignments: assignments ?? [],
    teams: teams ?? [],
    sessions,
    permissions: {
      canViewAssignedTeams: true,
      canViewAssignedSessions: context.role === "coach",
      canCreateSessions: false,
      canEditAttendance: false
    }
  }, { headers: noStore });
}
