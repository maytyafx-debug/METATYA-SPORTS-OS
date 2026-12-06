import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: noStore });
}
function isCoach(role: string) { return role === "coach"; }

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!["coach", "staff"].includes(context.role)) return fail("این فضای کاری فقط برای مربی و کارکنان سازمان است.", 403);

  const { data: link, error: linkError } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  if (linkError) return fail("بررسی اتصال حساب به پرونده سازمانی ناموفق بود.", 500);
  if (!link) return fail("حساب شما هنوز به پرونده سازمانی متصل نشده است؛ با مدیر سازمان تماس بگیرید.", 404);

  const today = new Date().toISOString().slice(0, 10);
  const { data: assignments, error: assignmentError } = await context.supabase.from("sports_team_assignments")
    .select("id,team_id,role,starts_on,ends_on,status,notes")
    .eq("tenant_id", context.tenantId).eq("member_id", link.member_id)
    .eq("status", "active").lte("starts_on", today)
    .or("ends_on.is.null,ends_on.gte." + today).order("starts_on", { ascending: false });
  if (assignmentError) return fail("دریافت مسئولیت‌های فعال ناموفق بود.", 500);

  const teamIds = [...new Set((assignments ?? []).map((item) => item.team_id))];
  const coachingTeamIds = [...new Set((assignments ?? [])
    .filter((item) => ["head_coach", "assistant_coach"].includes(item.role))
    .map((item) => item.team_id))];
  const { data: coachProfile, error: coachProfileError } = isCoach(context.role)
    ? await context.supabase.from("sports_coach_profiles").select("member_id")
      .eq("tenant_id", context.tenantId).eq("member_id", link.member_id)
      .eq("professional_status", "active").maybeSingle()
    : { data: null, error: null };
  if (coachProfileError) return fail("بررسی صلاحیت حرفه‌ای مربی ناموفق بود.", 500);
  const activeCoach = isCoach(context.role) && Boolean(coachProfile) && coachingTeamIds.length > 0;
  const { data: teams, error: teamsError } = teamIds.length
    ? await context.supabase.from("sports_teams").select("id,name,sport_catalogue_id,gender,age_group,season")
      .eq("tenant_id", context.tenantId).in("id", teamIds)
    : { data: [], error: null };
  if (teamsError) return fail("دریافت تیم‌های مرتبط ناموفق بود.", 500);

  const { data: roster, error: rosterError } = coachingTeamIds.length && activeCoach
    ? await context.supabase.from("sports_team_members")
      .select("id,team_id,member_id,starts_on,ends_on,status,sports_members!inner(full_name,membership_number,category)")
      .eq("tenant_id", context.tenantId).in("team_id", coachingTeamIds).eq("status", "active")
      .lte("starts_on", today).or("ends_on.is.null,ends_on.gte." + today)
    : { data: [], error: null };
  if (rosterError) return fail("دریافت فهرست ورزشکاران تیم ناموفق بود.", 500);\n  const normalizedRoster = (roster ?? []).flatMap((item) => {\n    const member = Array.isArray(item.sports_members) ? item.sports_members[0] : item.sports_members;\n    return member ? [{ ...item, sports_members: member }] : [];\n  });

  let sessions: unknown[] = [];
  if (activeCoach && coachingTeamIds.length) {
    const { data, error } = await context.supabase.from("sports_training_sessions")
      .select("id,title,sport_catalogue_id,team_id,coach_member_id,starts_at,ends_at,location,capacity,status,notes")
      .eq("tenant_id", context.tenantId).eq("coach_member_id", link.member_id).in("team_id", coachingTeamIds)
      .order("starts_at", { ascending: false }).limit(200);
    if (error) return fail("دریافت جلسات تمرین تخصیص‌یافته ناموفق بود.", 500);
    sessions = data ?? [];
  }

  return NextResponse.json({
    member_id: link.member_id, assignments: assignments ?? [], teams: context.role === "coach" ? (teams ?? []).filter((team) => coachingTeamIds.includes(team.id)) : teams ?? [],
    roster: normalizedRoster, sessions,
    permissions: {
      canViewAssignedTeams: true,
      canViewAssignedSessions: activeCoach,
      canCreateSessions: activeCoach,
      canEditAttendance: activeCoach
    }
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!isCoach(context.role)) return fail("فقط مربی فعال می‌تواند از این مسیر جلسه تمرین ثبت کند.", 403);

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("ساختار جلسه معتبر نیست.");
  const input = body as Record<string, unknown>;
  const teamId = input.team_id;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const startsAt = typeof input.starts_at === "string" ? Date.parse(input.starts_at) : NaN;
  const endsAt = typeof input.ends_at === "string" ? Date.parse(input.ends_at) : NaN;
  const location = typeof input.location === "string" && input.location.trim() ? input.location.trim() : null;
  const notes = typeof input.notes === "string" && input.notes.trim() ? input.notes.trim() : null;
  const capacity = input.capacity == null || input.capacity === "" ? null : Number(input.capacity);
  if (typeof teamId !== "string" || !UUID.test(teamId) || title.length < 2 || title.length > 180 ||
      !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt ||
      (location !== null && location.length > 180) || (notes !== null && notes.length > 2000) ||
      (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 10000))) {
    return fail("تیم، عنوان، زمان یا ظرفیت جلسه معتبر نیست.");
  }

  const { data: link, error: linkError } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  if (linkError || !link) return fail("اتصال حساب مربی به پرونده سازمانی معتبر نیست.", 403);
  const today = new Date().toISOString().slice(0, 10);
  const { data: assignment, error: assignmentError } = await context.supabase.from("sports_team_assignments")
    .select("id").eq("tenant_id", context.tenantId).eq("member_id", link.member_id)
    .eq("team_id", teamId).in("role", ["head_coach", "assistant_coach"]).eq("status", "active").lte("starts_on", today)
    .or("ends_on.is.null,ends_on.gte." + today).limit(1).maybeSingle();
  if (assignmentError || !assignment) return fail("برای این تیم مسئولیت فعال مربی ندارید.", 403);

  const { data: profile, error: profileError } = await context.supabase.from("sports_coach_profiles")
    .select("member_id").eq("tenant_id", context.tenantId).eq("member_id", link.member_id)
    .eq("professional_status", "active").maybeSingle();
  if (profileError || !profile) return fail("پرونده حرفه‌ای مربی فعال نیست.", 403);

  const { data: team, error: teamError } = await context.supabase.from("sports_teams")
    .select("id,sport_catalogue_id").eq("tenant_id", context.tenantId).eq("id", teamId).eq("status", "active").maybeSingle();
  if (teamError || !team) return fail("تیم انتخاب‌شده فعال نیست.", 404);
  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id ?? team.sport_catalogue_id, null);
  if (!catalogue.ok) return fail(catalogue.error);

  const { data, error } = await context.supabase.from("sports_training_sessions").insert({
    tenant_id: context.tenantId, team_id: teamId, title, sport_catalogue_id: catalogue.id,
    coach_member_id: link.member_id, starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(endsAt).toISOString(), location, capacity, notes,
    created_by: context.user.id, status: "planned"
  }).select("id,title,team_id,coach_member_id,starts_at,ends_at,location,capacity,status,notes").single();
  if (error) return fail("ثبت جلسه انجام نشد؛ دسترسی تیم و اطلاعات جلسه بررسی شود.", 400);
  return NextResponse.json({ session: data }, { status: 201, headers: noStore });
}
