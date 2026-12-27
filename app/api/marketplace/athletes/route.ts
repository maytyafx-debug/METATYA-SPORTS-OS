import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const sport = request.nextUrl.searchParams.get("sport")?.trim().slice(0, 100);
  const city = request.nextUrl.searchParams.get("city")?.trim().slice(0, 120);

  let query = supabase
    .from("sports_market_athletes")
    .select("id,full_name,sport_name,sport_slug,discipline,city,country_code,bio,career_started_year,achievements,records,sponsorship_pitch,verification_status")
    .eq("profile_status", "published")
    .eq("profile_visibility", "public")
    .eq("verification_status", "verified")
    .order("created_at", { ascending: false })
    .limit(60);

  if (sport) query = query.ilike("sport_name", `%${sport}%`);
  if (city) query = query.ilike("city", `%${city}%`);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "دریافت فهرست ورزشکاران ممکن نشد." }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ athletes: data ?? [] }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "برای ساخت پروفایل ابتدا وارد حساب شوید." }, { status: 401, headers: NO_STORE });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "اطلاعات پروفایل معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const input = body as Record<string, unknown>;
  const fullName = typeof input.full_name === "string" ? input.full_name.trim() : "";
  const sportName = typeof input.sport_name === "string" ? input.sport_name.trim() : "";
  const discipline = typeof input.discipline === "string" ? input.discipline.trim() : null;
  const city = typeof input.city === "string" ? input.city.trim() : null;
  const bio = typeof input.bio === "string" ? input.bio.trim() : null;
  const pitch = typeof input.sponsorship_pitch === "string" ? input.sponsorship_pitch.trim() : null;
  const ageBand = input.age_band === "under_18" ? "under_18" : input.age_band === "18_plus" ? "18_plus" : "undisclosed";
  const careerYear = input.career_started_year == null || input.career_started_year === ""
    ? null : Number(input.career_started_year);
  const achievements = Array.isArray(input.achievements) ? input.achievements : [];
  const records = Array.isArray(input.records) ? input.records : [];

  if (fullName.length < 2 || fullName.length > 150 || sportName.length < 2 || sportName.length > 100) {
    return NextResponse.json({ error: "نام و رشته ورزشی معتبر الزامی است." }, { status: 400, headers: NO_STORE });
  }
  if ((discipline && discipline.length > 120) || (city && city.length > 120) ||
      (bio && bio.length > 2000) || (pitch && pitch.length > 2000) ||
      (careerYear !== null && (!Number.isInteger(careerYear) || careerYear < 1900 || careerYear > new Date().getFullYear()))) {
    return NextResponse.json({ error: "یکی از فیلدهای پروفایل معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if (achievements.length > 30 || achievements.some(value => typeof value !== "string" || value.trim().length > 150)) {
    return NextResponse.json({ error: "فهرست افتخارات معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if (records.length > 50 || records.some(value => !value || typeof value !== "object" || Array.isArray(value))) {
    return NextResponse.json({ error: "ساختار رکوردها معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const safeRecords = records.map((value) => {
    const record = value as Record<string, unknown>;
    const label = typeof record.label === "string" ? record.label.trim() : "";
    const recordValue = typeof record.value === "string" || typeof record.value === "number" ? record.value : null;
    const unit = typeof record.unit === "string" ? record.unit.trim() : "";
    if (!label || label.length > 120 || recordValue === null || String(recordValue).length > 80 || unit.length > 40) {
      return null;
    }
    return { label, value: recordValue, unit };
  });
  if (safeRecords.some(value => value === null)) {
    return NextResponse.json({ error: "هر رکورد باید شامل عنوان، مقدار و واحد معتبر باشد." }, { status: 400, headers: NO_STORE });
  }

  const isMinor = ageBand === "under_18";
  const { data, error } = await supabase
    .from("sports_market_athletes")
    .upsert({
      user_id: user.id,
      full_name: fullName,
      sport_name: sportName,
      discipline,
      city,
      bio,
      sponsorship_pitch: pitch,
      career_started_year: careerYear,
      achievements: achievements.map(value => (value as string).trim()).filter(Boolean),
      records: safeRecords,
      age_band: ageBand,
      guardian_consent_status: isMinor ? "pending" : "not_required",
      profile_visibility: isMinor ? "private" : "public",
      profile_status: isMinor ? "draft" : "published",
      verification_status: "unverified",
    }, { onConflict: "user_id" })
    .select("id,full_name,sport_name,discipline,city,profile_status,profile_visibility,guardian_consent_status,verification_status")
    .single();

  if (error) {
    return NextResponse.json({ error: "ذخیره پروفایل انجام نشد. پس از تأیید ساختار دیتابیس دوباره تلاش کنید." }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json({ athlete: data }, { status: 201, headers: NO_STORE });
}
