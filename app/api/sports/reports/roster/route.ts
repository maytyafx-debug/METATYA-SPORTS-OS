import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const kinds = new Set(["athletes", "coaches", "referees", "board", "champions"]);
const honorTypes = new Set(["championship", "cup", "medal", "title", "achievement"]);

type NamedRow = {
  id: string;
  name: string | null;
  sport_type: string | null;
  status: string;
  code?: string | null;
  grade?: string | null;
  detail?: string | null;
  position?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  title?: string | null;
  year?: number | null;
  medal_type?: string | null;
  achievement_level?: string | null;
  competition_name?: string | null;
  honor_type?: string | null;
  consent_status?: string | null;
};

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function csvResponse(rows: NamedRow[]) {
  const headers = ["شناسه", "نام", "رشته", "وضعیت", "کد", "درجه", "توضیحات", "سمت", "شروع مسئولیت", "پایان مسئولیت", "عنوان افتخار", "سال", "نوع افتخار", "مدال", "سطح", "نام مسابقه", "وضعیت رضایت"];
  const values = rows.map((row) => [
    row.id, row.name, row.sport_type, row.status, row.code, row.grade, row.detail,
    row.position, row.start_date, row.end_date, row.title, row.year, row.honor_type,
    row.medal_type, row.achievement_level, row.competition_name, row.consent_status,
  ]);
  const csv = "\uFEFF" + [headers, ...values].map((line) => line.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      ...noStore,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="sports-named-report.csv"',
    },
  });
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "owner" && context.role !== "admin") {
    return NextResponse.json({ error: "گزارش‌های اسمی فقط برای مالک و مدیر سازمان مجاز است." }, { status: 403, headers: noStore });
  }

  const params = request.nextUrl.searchParams;
  const kind = params.get("kind") ?? "";
  const sport = params.get("sport")?.trim() ?? "";
  const status = params.get("status") ?? "";
  const yearValue = params.get("year");
  const honorType = params.get("honor_type") ?? "";
  if (!kinds.has(kind)) return NextResponse.json({ error: "نوع گزارش معتبر نیست." }, { status: 400, headers: noStore });
  if (sport.length > 100) return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400, headers: noStore });
  const year = yearValue ? Number(yearValue) : null;
  if (yearValue && (!/^\d{4}$/.test(yearValue) || !Number.isInteger(year) || year! < 1900 || year! > 2200)) {
    return NextResponse.json({ error: "سال گزارش معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (kind === "champions" && honorType && !honorTypes.has(honorType)) {
    return NextResponse.json({ error: "نوع افتخار معتبر نیست." }, { status: 400, headers: noStore });
  }

  let rows: NamedRow[] = [];
  if (kind === "athletes") {
    if (status && !["pending", "active", "inactive", "suspended", "expired"].includes(status)) return NextResponse.json({ error: "وضعیت ورزشکار معتبر نیست." }, { status: 400, headers: noStore });
    let query = context.supabase.from("sports_athlete_profiles")
      .select("id,athlete_code,gender,county,membership_status,created_at,sports_members!inner(full_name,sport_type)")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(500);
    if (sport) query = query.eq("sports_members.sport_type", sport);
    if (status) query = query.eq("membership_status", status);
    if (year) query = query.gte("created_at", year + "-01-01T00:00:00.000Z").lte("created_at", year + "-12-31T23:59:59.999Z");
    const result = await query;
    if (result.error) return NextResponse.json({ error: "گزارش ورزشکاران تهیه نشد." }, { status: 500, headers: noStore });
    rows = (result.data ?? []).map((item) => ({
      id: item.id, name: item.sports_members?.[0]?.full_name ?? null, sport_type: item.sports_members?.[0]?.sport_type ?? null,
      status: item.membership_status, code: item.athlete_code, detail: [item.county, item.gender].filter(Boolean).join(" · "),
    }));
  } else if (kind === "coaches") {
    if (status && !["pending", "active", "inactive", "suspended", "expired"].includes(status)) return NextResponse.json({ error: "وضعیت مربی معتبر نیست." }, { status: 400, headers: noStore });
    let query = context.supabase.from("sports_coach_profiles")
      .select("id,coach_code,specialty,coaching_grade,professional_status,created_at,sports_members!inner(full_name,sport_type)")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(500);
    if (sport) query = query.eq("sports_members.sport_type", sport);
    if (status) query = query.eq("professional_status", status);
    if (year) query = query.gte("created_at", year + "-01-01T00:00:00.000Z").lte("created_at", year + "-12-31T23:59:59.999Z");
    const result = await query;
    if (result.error) return NextResponse.json({ error: "گزارش مربیان تهیه نشد." }, { status: 500, headers: noStore });
    rows = (result.data ?? []).map((item) => ({
      id: item.id, name: item.sports_members?.[0]?.full_name ?? null, sport_type: item.sports_members?.[0]?.sport_type ?? null,
      status: item.professional_status, code: item.coach_code, grade: item.coaching_grade, detail: item.specialty,
    }));
  } else if (kind === "referees") {
    if (status && !["pending", "active", "inactive", "suspended", "expired"].includes(status)) return NextResponse.json({ error: "وضعیت داور معتبر نیست." }, { status: 400, headers: noStore });
    let query = context.supabase.from("sports_referee_profiles")
      .select("id,referee_code,referee_grade,permitted_sports,activity_status,created_at,sports_members!inner(full_name,sport_type)")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(500);
    if (sport) query = query.eq("sports_members.sport_type", sport);
    if (status) query = query.eq("activity_status", status);
    if (year) query = query.gte("created_at", year + "-01-01T00:00:00.000Z").lte("created_at", year + "-12-31T23:59:59.999Z");
    const result = await query;
    if (result.error) return NextResponse.json({ error: "گزارش داوران تهیه نشد." }, { status: 500, headers: noStore });
    rows = (result.data ?? []).map((item) => ({
      id: item.id, name: item.sports_members?.[0]?.full_name ?? null, sport_type: item.sports_members?.[0]?.sport_type ?? null,
      status: item.activity_status, code: item.referee_code, grade: item.referee_grade, detail: item.permitted_sports.join("، "),
    }));
  } else if (kind === "board") {
    if (status && !["active", "ended"].includes(status)) return NextResponse.json({ error: "وضعیت دوره مسئولیت معتبر نیست." }, { status: 400, headers: noStore });
    let query = context.supabase.from("sports_board_membership_terms")
      .select("id,position_title_snapshot,start_date,end_date,notes,sports_members!inner(full_name,sport_type)")
      .eq("tenant_id", context.tenantId).order("start_date", { ascending: false }).limit(500);
    if (sport) query = query.eq("sports_members.sport_type", sport);
    if (status === "active") query = query.is("end_date", null);
    if (status === "ended") query = query.not("end_date", "is", null);
    if (year) query = query.gte("start_date", year + "-01-01").lte("start_date", year + "-12-31");
    const result = await query;
    if (result.error) return NextResponse.json({ error: "گزارش هیئت‌رئیسه تهیه نشد." }, { status: 500, headers: noStore });
    rows = (result.data ?? []).map((item) => ({
      id: item.id, name: item.sports_members?.[0]?.full_name ?? null, sport_type: item.sports_members?.[0]?.sport_type ?? null,
      status: item.end_date ? "ended" : "active", position: item.position_title_snapshot,
      start_date: item.start_date, end_date: item.end_date, detail: item.notes,
    }));
  } else {
    if (status && !["published", "draft"].includes(status)) return NextResponse.json({ error: "وضعیت افتخار معتبر نیست." }, { status: 400, headers: noStore });
    let query = context.supabase.from("sports_honors")
      .select("id,subject_name,recipient_display,title,honor_type,sport_type,achievement_year,achievement_level,competition_name,medal_type,consent_status,is_public")
      .eq("tenant_id", context.tenantId).order("achievement_year", { ascending: false }).limit(500);
    if (sport) query = query.eq("sport_type", sport);
    if (year) query = query.eq("achievement_year", year);
    if (honorType) query = query.eq("honor_type", honorType);
    if (status === "published") query = query.eq("is_public", true);
    if (status === "draft") query = query.eq("is_public", false);
    const result = await query;
    if (result.error) return NextResponse.json({ error: "گزارش قهرمانان و مدال‌آوران تهیه نشد." }, { status: 500, headers: noStore });
    rows = (result.data ?? []).map((item) => ({
      id: item.id, name: item.subject_name ?? item.recipient_display ?? null, sport_type: item.sport_type,
      status: item.is_public ? "published" : "draft", title: item.title, year: item.achievement_year,
      honor_type: item.honor_type, medal_type: item.medal_type, achievement_level: item.achievement_level,
      competition_name: item.competition_name, consent_status: item.consent_status,
    }));
  }

  if (params.get("format") === "csv") return csvResponse(rows);
  return NextResponse.json({ kind, filters: { sport: sport || null, status: status || null, year, honor_type: honorType || null }, rows }, { headers: noStore });
}
