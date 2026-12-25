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
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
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

  const memberId = input.member_id == null || input.member_id === "" ? null : input.member_id;
  if (memberId !== null && (typeof memberId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(memberId))) {
    return NextResponse.json({ error: "شناسه پرونده هویتی معتبر نیست." }, { status: 400 });
  }
  let fullName = cleanText(input.full_name, 150);
  let sportType = cleanText(input.sport_type, 100);
  if (memberId) {
    const { data: existingMember, error: memberError } = await context.supabase
      .from("sports_members").select("id,full_name,sport_type")
      .eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
    if (memberError) return NextResponse.json({ error: "بررسی پرونده هویتی ناموفق بود." }, { status: 400 });
    if (!existingMember) return NextResponse.json({ error: "شخص انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404 });
    fullName = existingMember.full_name;
    sportType = existingMember.sport_type;
  }
  if (!memberId && (!fullName || fullName.length < 2)) {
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
    p_member_id: memberId,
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

const SPECIALIST_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه اصلاح پرونده را دارد." }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !SPECIALIST_UUID.test(input.id) || !isKind(typeof input.kind === "string" ? input.kind : null))
    return NextResponse.json({ error: "شناسه یا نوع پرونده معتبر نیست." }, { status: 400 });
  const kind = input.kind as SpecialistKind;
  const table = kind === "coach" ? "sports_coach_profiles" : "sports_referee_profiles";
  const statusColumn = kind === "coach" ? "professional_status" : "activity_status";
  const codeColumn = kind === "coach" ? "coach_code" : "referee_code";
  const gradeColumn = kind === "coach" ? "coaching_grade" : "referee_grade";
  const expiryColumn = kind === "coach" ? "certificate_valid_until" : "card_valid_until";
  const current = await context.supabase.from(table).select("id,member_id").eq("id",input.id).eq("tenant_id",context.tenantId).maybeSingle();
  if (current.error) return NextResponse.json({ error: "بررسی پرونده ناموفق بود." }, { status: 400 });
  if (!current.data) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404 });
  if (input.action === "archive") {
    const { data, error } = await context.supabase.from(table).update({ [statusColumn]: "inactive" }).eq("id",input.id).eq("tenant_id",context.tenantId).select("id").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "غیرفعال‌سازی پرونده انجام نشد." }, { status: 400 });
    return NextResponse.json({ archived: true }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const fullName = cleanText(input.full_name,150), sportType = cleanText(input.sport_type,100);
  const code = cleanText(input.code,50), grade = cleanText(input.grade,60);
  const validUntil = input.valid_until === "" || input.valid_until == null ? null : input.valid_until;
  const status = typeof input.status === "string" ? input.status : "active";
  if (!fullName || fullName.length < 2 || (validUntil !== null && !validDate(validUntil)) || !STATUSES.includes(status as (typeof STATUSES)[number]))
    return NextResponse.json({ error: "اطلاعات پرونده معتبر نیست." }, { status: 400 });
  // Validate the complete payload before the first write. Invalid referee-sport
  // input must never leave the linked member's name or sport partially updated.
  const profile: Record<string, unknown> = {[codeColumn]:code,[gradeColumn]:grade,[expiryColumn]:validUntil,[statusColumn]:status};
  if (kind === "coach") profile.specialty = cleanText(input.specialty,120);
  else {
    const sports = Array.isArray(input.permitted_sports) ? input.permitted_sports : [];
    if (sports.length > 30 || sports.some((v)=>typeof v!=="string" || v.trim().length>100))
      return NextResponse.json({error:"فهرست رشته‌های مجاز معتبر نیست."},{status:400});
    profile.permitted_sports = [...new Set(sports.map((v)=>(v as string).trim()).filter(Boolean))];
  }

  const memberUpdate = await context.supabase.from("sports_members").update({full_name:fullName,sport_type:sportType,change_reason:kind === "coach" ? "ویرایش پرونده مربی" : "ویرایش پرونده داور"}).eq("id",current.data.member_id).eq("tenant_id",context.tenantId).select("id").maybeSingle();
  if (memberUpdate.error || !memberUpdate.data) return NextResponse.json({ error: "اصلاح مشخصات پایه ناموفق بود." }, { status: 400 });
  const {data,error}=await context.supabase.from(table).update(profile).eq("id",input.id).eq("tenant_id",context.tenantId).select("id").maybeSingle();
  if(error || !data) return NextResponse.json({error:"ذخیره اصلاحات پرونده ناموفق بود."},{status:400});
  return NextResponse.json({updated:true},{headers:{"Cache-Control":"private, no-store"}});
}
