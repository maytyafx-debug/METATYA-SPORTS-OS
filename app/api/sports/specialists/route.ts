import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const KINDS = ["coach", "referee"] as const;
type SpecialistKind = (typeof KINDS)[number];
const STATUSES = ["pending", "active", "inactive", "suspended", "expired"] as const;

function isKind(value: string | null): value is SpecialistKind {
  return value !== null && KINDS.includes(value as SpecialistKind);
}
function isManager(role: string) {
  return role === "owner" || role === "admin";
}
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned ? cleaned.slice(0, max) : null;
}
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!isManager(context.role)) {
    return NextResponse.json({ error: "اجازه مشاهده بانک اطلاعات متخصصان را ندارید." }, { status: 403 });
  }

  const kind = request.nextUrl.searchParams.get("kind");
  if (!isKind(kind)) return NextResponse.json({ error: "نوع پرونده معتبر نیست." }, { status: 400 });

  const table = kind === "coach" ? "sports_coach_profiles" : "sports_referee_profiles";
  const fields = kind === "coach"
    ? "id,member_id,coach_code,specialty,coaching_grade,certificate_valid_until,professional_status,created_at,sports_members!inner(full_name,sport_type)"
    : "id,member_id,referee_code,referee_grade,permitted_sports,card_valid_until,activity_status,created_at,sports_members!inner(full_name,sport_type)";
  const { data, error } = await context.supabase.from(table).select(fields)
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "دریافت پرونده‌ها ناموفق بود." }, { status: 500 });
  return NextResponse.json({ specialists: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!isManager(context.role)) {
    return NextResponse.json({ error: "فقط مدیر یا مالک سازمان می‌تواند پرونده متخصص ثبت کند." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات پرونده معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const kind = input.kind;
  if (!isKind(typeof kind === "string" ? kind : null)) {
    return NextResponse.json({ error: "نوع پرونده معتبر نیست." }, { status: 400 });
  }

  const fullName = cleanText(input.full_name, 150);
  const sportType = cleanText(input.sport_type, 100);
  if (!fullName || fullName.length < 2) {
    return NextResponse.json({ error: "نام و نام خانوادگی معتبر الزامی است." }, { status: 400 });
  }
  const code = cleanText(input.code, 50);
  const grade = cleanText(input.grade, 60);
  const validUntil = input.valid_until === "" || input.valid_until == null ? null : input.valid_until;
  if (validUntil !== null && !validDate(validUntil)) {
    return NextResponse.json({ error: "تاریخ اعتبار مدرک معتبر نیست." }, { status: 400 });
  }
  const status = typeof input.status === "string" ? input.status : "active";
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) {
    return NextResponse.json({ error: "وضعیت پرونده معتبر نیست." }, { status: 400 });
  }

  let profile: Record<string, string | string[] | null>;
  if (kind === "coach") {
    const specialty = cleanText(input.specialty, 120);
    profile = { code, specialty, grade, valid_until: validUntil, status };
  } else {
    const rawSports = Array.isArray(input.permitted_sports) ? input.permitted_sports : [];
    if (rawSports.length > 30 || rawSports.some((item) => typeof item !== "string" || item.trim().length > 100)) {
      return NextResponse.json({ error: "فهرست رشته‌های مجاز معتبر نیست." }, { status: 400 });
    }
    profile = {
      code,
      grade,
      permitted_sports: [...new Set(rawSports.map((item) => (item as string).trim()).filter(Boolean))],
      valid_until: validUntil,
      status,
    };
  }

  const { data, error } = await context.supabase.rpc("create_sports_specialist", {
    p_tenant_id: context.tenantId,
    p_kind: kind,
    p_full_name: fullName,
    p_phone: null,
    p_sport_type: sportType,
    p_profile: profile,
  });
  if (error) {
    const forbidden = /forbidden|permission|not authorized/i.test(error.message);
    return NextResponse.json(
      { error: forbidden ? "اجازه ثبت این پرونده را ندارید." : "ثبت پرونده انجام نشد؛ وضعیت مهاجرت و اطلاعات ورودی بررسی شود." },
      { status: forbidden ? 403 : 400 },
    );
  }

  return NextResponse.json({ profile_id: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
