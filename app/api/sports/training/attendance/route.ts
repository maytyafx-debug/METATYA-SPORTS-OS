import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses = new Set(["present", "absent", "late", "excused"]);
function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

type TenantContext = Extract<Awaited<ReturnType<typeof resolveTenant>>, { ok: true }>;
type SessionAccess = { id: string; team_id: string | null; coach_member_id?: string | null; status: string; capacity: number | null };
async function resolveCoachSession(context: TenantContext, sessionId: string): Promise<{ error: string; status: number } | { session: SessionAccess; memberId: string }> {
  const { data: link, error: linkError } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  if (linkError || !link) return { error: "اتصال حساب مربی معتبر نیست.", status: 403 };
  const { data: session, error } = await context.supabase.from("sports_training_sessions")
    .select("id,team_id,coach_member_id,status,capacity").eq("id", sessionId)
    .eq("tenant_id", context.tenantId).eq("coach_member_id", link.member_id).maybeSingle();
  if (error || !session || !session.team_id) return { error: "جلسه به مربی یا تیم شما تخصیص نیافته است.", status: 403 };
  return { session, memberId: link.member_id };
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (!sessionId || !UUID.test(sessionId)) return fail("شناسه جلسه معتبر نیست.");

  let session: SessionAccess;
  const isManager = managers.has(context.role);
  if (isManager) {
    const { data, error } = await context.supabase.from("sports_training_sessions")
      .select("id,status,capacity,team_id").eq("id", sessionId).eq("tenant_id", context.tenantId).maybeSingle();
    if (error) return fail("بررسی جلسه ناموفق بود.", 500);
    if (!data) return fail("جلسه در سازمان فعال پیدا نشد.", 404);
    session = data;
  } else if (context.role === "coach") {
    const resolved = await resolveCoachSession(context, sessionId);
    if (!("session" in resolved)) return fail(resolved.error, resolved.status);
    session = resolved.session;
  } else return fail("دسترسی مشاهده حضور و غیاب مجاز نیست.", 403);

  const { data, error } = await context.supabase.from("sports_training_attendance")
    .select("id,member_id,attendance_status,note,marked_at,sports_members!sports_training_attendance_member_fk(full_name,membership_number)")
    .eq("tenant_id", context.tenantId).eq("session_id", sessionId).order("marked_at", { ascending: false });
  if (error) return fail("دریافت سوابق حضور و غیاب ناموفق بود.", 500);

  let roster: { member_id: string; sports_members: { full_name: string; membership_number: string | null; category: string | null }[] }[] = [];
  if (context.role === "coach") {
    const today = new Date().toISOString().slice(0, 10);
    const { data: rosterData, error: rosterError } = await context.supabase.from("sports_team_members")
      .select("member_id,sports_members!inner(full_name,membership_number,category)")
      .eq("tenant_id", context.tenantId).eq("team_id", session.team_id).eq("status", "active")
      .lte("starts_on", today).or("ends_on.is.null,ends_on.gte." + today);
    if (rosterError) return fail("دریافت فهرست تیم ناموفق بود.", 500);
    roster = rosterData ?? [];
  }
  return NextResponse.json({ session, attendance: data ?? [], roster }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  const isManager = managers.has(context.role);
  if (!isManager && context.role !== "coach") return fail("فقط مدیر یا مربی فعال مجاز به ثبت حضور و غیاب است.", 403);

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("ساختار حضور و غیاب معتبر نیست.");
  const input = body as Record<string, unknown>;
  const sessionId = input.session_id;
  const entries = input.entries;
  if (typeof sessionId !== "string" || !UUID.test(sessionId) || !Array.isArray(entries) ||
      entries.length < 1 || entries.length > 200) return fail("جلسه و فهرست حضور و غیاب معتبر الزامی است.");

  let session: SessionAccess;
  if (isManager) {
    const { data, error } = await context.supabase.from("sports_training_sessions")
      .select("id,status,capacity,team_id").eq("id", sessionId).eq("tenant_id", context.tenantId).maybeSingle();
    if (error) return fail("بررسی جلسه ناموفق بود.", 500);
    if (!data) return fail("جلسه در سازمان فعال پیدا نشد.", 404);
    session = data;
  } else {
    const resolved = await resolveCoachSession(context, sessionId);
    if (!("session" in resolved)) return fail(resolved.error, resolved.status);
    session = resolved.session;
  }
  if (session.status !== "planned") return fail("پس از نهایی‌شدن جلسه، سوابق حضور و غیاب قابل تغییر نیستند.", 409);

  const seen = new Set<string>();
  const normalized: { tenant_id: string; session_id: string; member_id: string; attendance_status: string; note: string | null; marked_by: string; marked_at: string }[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("یکی از ردیف‌های حضور و غیاب معتبر نیست.");
    const row = raw as Record<string, unknown>;
    const memberId = row.member_id, status = row.attendance_status;
    const note = row.note == null || row.note === "" ? null : row.note;
    if (typeof memberId !== "string" || !UUID.test(memberId) || seen.has(memberId) ||
        typeof status !== "string" || !statuses.has(status) ||
        (note !== null && (typeof note !== "string" || note.trim().length > 500))) {
      return fail("شناسه ورزشکار، وضعیت یا توضیح حضور و غیاب معتبر نیست.");
    }
    seen.add(memberId);
    normalized.push({
      tenant_id: context.tenantId, session_id: sessionId, member_id: memberId,
      attendance_status: status, note: typeof note === "string" ? note.trim() || null : null,
      marked_by: context.user.id, marked_at: new Date().toISOString()
    });
  }

  const memberIds = normalized.map((item) => item.member_id);
  if (context.role === "coach") {
    if (!session.team_id) return fail("این جلسه به تیم مشخصی متصل نیست و ثبت حضور برای آن ممکن نیست.", 409);
    const today = new Date().toISOString().slice(0, 10);
    const { data: roster, error: rosterError } = await context.supabase.from("sports_team_members")
      .select("member_id").eq("tenant_id", context.tenantId).eq("team_id", session.team_id)
      .eq("status", "active").lte("starts_on", today).or("ends_on.is.null,ends_on.gte." + today)
      .in("member_id", memberIds);
    if (rosterError) return fail("اعتبارسنجی فهرست تیم ناموفق بود.", 500);
    if ((roster ?? []).length !== memberIds.length) return fail("فقط ورزشکاران فعال تیم تخصیص‌یافته قابل ثبت هستند.", 403);
  } else {
    const { data: members, error: membersError } = await context.supabase.from("sports_members")
      .select("id").eq("tenant_id", context.tenantId).in("id", memberIds);
    if (membersError) return fail("اعتبارسنجی فهرست ورزشکاران ناموفق بود.", 500);
    if ((members ?? []).length !== memberIds.length) return fail("یک یا چند ورزشکار به سازمان فعال تعلق ندارند.", 403);
  }

  if (session.capacity !== null) {
    const { data: currentAttendance, error: attendanceError } = await context.supabase.from("sports_training_attendance")
      .select("member_id").eq("tenant_id", context.tenantId).eq("session_id", sessionId);
    if (attendanceError) return fail("بررسی ظرفیت جلسه ناموفق بود.", 500);
    const totalMembers = new Set([...(currentAttendance ?? []).map((item) => item.member_id), ...memberIds]);
    if (totalMembers.size > session.capacity) return fail("تعداد ورزشکاران از ظرفیت جلسه بیشتر است.", 409);
  }

  const { data, error } = await context.supabase.from("sports_training_attendance")
    .upsert(normalized, { onConflict: "session_id,member_id" })
    .select("id,member_id,attendance_status,note,marked_at");
  if (error) return fail("ثبت حضور و غیاب انجام نشد؛ مجوز تیم و فهرست ورزشکاران بررسی شود.", 400);
  return NextResponse.json({ attendance: data ?? [], message: "سوابق حضور و غیاب ثبت شد." }, { headers: noStore });
}
