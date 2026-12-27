import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const KINDS = ["coach", "referee"] as const;
type SpecialistKind = (typeof KINDS)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ["active", "inactive"] as const;
const NO_STORE = { "Cache-Control": "private, no-store" };
const tableFor = (kind: SpecialistKind) => kind === "coach" ? "sports_coaches" : "sports_referees";
const isManager = (role: string) => role === "owner" || role === "admin";
function isKind(value: string | null): value is SpecialistKind {
  return value !== null && KINDS.includes(value as SpecialistKind);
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
function mapRow(row: Record<string, unknown>, kind: SpecialistKind, member: { full_name: string; sport_type: string | null } | null) {
  const person = member ?? { full_name: String(row.full_name ?? ""), sport_type: typeof row.sport_type === "string" ? row.sport_type : null };
  return kind === "coach" ? {
    id: row.id, member_id: row.member_id, coach_code: row.credential_number,
    specialty: row.category, coaching_grade: row.credential_level,
    certificate_valid_until: row.credential_valid_until, professional_status: row.status,
    created_at: row.created_at, sports_members: person,
  } : {
    id: row.id, member_id: row.member_id, referee_code: row.credential_number,
    referee_grade: row.credential_level, permitted_sports: row.permitted_sports ?? [],
    card_valid_until: row.credential_valid_until, activity_status: row.status,
    created_at: row.created_at, sports_members: person,
  };
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "اجازه مشاهده بانک اطلاعات متخصصان را ندارید." }, { status: 403, headers: NO_STORE });
  const kind = request.nextUrl.searchParams.get("kind");
  if (!isKind(kind)) return NextResponse.json({ error: "نوع پرونده معتبر نیست." }, { status: 400, headers: NO_STORE });

  const fields = kind === "coach"
    ? "id,tenant_id,member_id,full_name,sport_type,credential_level,credential_number,category,notes,status,credential_valid_until,created_at"
    : "id,tenant_id,member_id,full_name,sport_type,credential_level,credential_number,category,notes,status,credential_valid_until,permitted_sports,created_at";
  const { data, error } = await context.supabase.from(tableFor(kind))
    .select(fields).eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "دریافت پرونده‌ها ناموفق بود." }, { status: 500, headers: NO_STORE });
  const memberIds = [...new Set((data ?? []).map((row) => row.member_id).filter((id): id is string => typeof id === "string"))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members").select("id,full_name,sport_type")
        .eq("tenant_id", context.tenantId).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "اتصال پرونده متخصصان به بانک اعضا ناموفق بود." }, { status: 500, headers: NO_STORE });
  const memberMap = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    specialists: (data ?? []).map((row) => mapRow(row, kind, row.member_id ? memberMap.get(row.member_id) ?? null : null)),
  }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان می‌تواند پرونده متخصص ثبت کند." }, { status: 403, headers: NO_STORE });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات پرونده معتبر نیست." }, { status: 400, headers: NO_STORE });
  const input = body as Record<string, unknown>;
  const kind = typeof input.kind === "string" ? input.kind : null;
  if (!isKind(kind)) return NextResponse.json({ error: "نوع پرونده معتبر نیست." }, { status: 400, headers: NO_STORE });
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id)) {
    return NextResponse.json({ error: "برای جلوگیری از پرونده تکراری، ابتدا شخص را از بانک اطلاعات اعضا انتخاب کنید." }, { status: 400, headers: NO_STORE });
  }
  const { data: member, error: memberError } = await context.supabase.from("sports_members")
    .select("id,full_name,sport_type,status").eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در همین سازمان پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (member.status !== "active") return NextResponse.json({ error: "اتصال نقش تخصصی فقط به پرونده عضو فعال مجاز است." }, { status: 409, headers: NO_STORE });

  const code = cleanText(input.code, 100);
  const grade = cleanText(input.grade, 120);
  const validUntil = input.valid_until === "" || input.valid_until == null ? null : input.valid_until;
  const status = typeof input.status === "string" ? input.status : "active";
  if ((validUntil !== null && !validDate(validUntil)) || !STATUSES.includes(status as (typeof STATUSES)[number])) {
    return NextResponse.json({ error: "تاریخ اعتبار یا وضعیت پرونده معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const specialty = cleanText(input.specialty, 120);
  const rawSports = Array.isArray(input.permitted_sports) ? input.permitted_sports : [];
  if (rawSports.length > 30 || rawSports.some((item) => typeof item !== "string" || item.trim().length > 100)) {
    return NextResponse.json({ error: "فهرست رشته‌های مجاز معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const permittedSports = [...new Set(rawSports.map((item) => (item as string).trim()).filter(Boolean))];
  const payload = {
    tenant_id: context.tenantId, member_id: member.id, full_name: member.full_name,
    sport_type: member.sport_type, credential_level: grade, credential_number: code,
    category: kind === "coach" ? specialty : permittedSports.join("، ") || null,
    credential_valid_until: validUntil, status,
    ...(kind === "referee" ? { permitted_sports: permittedSports } : {}),
  };
  const { data, error } = await context.supabase.from(tableFor(kind)).insert(payload)
    .select("id,member_id").single();
  if (error) return NextResponse.json({ error: error.code === "23505" ? "این شخص قبلاً در این بانک تخصصی ثبت شده است." : "ثبت پرونده متخصص ناموفق بود." }, { status: error.code === "23505" ? 409 : 400, headers: NO_STORE });
  return NextResponse.json({ profile_id: data.id, member_id: data.member_id }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه اصلاح پرونده را دارد." }, { status: 403, headers: NO_STORE });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: NO_STORE });
  const input = body as Record<string, unknown>;
  const kind = typeof input.kind === "string" ? input.kind : null;
  if (typeof input.id !== "string" || !UUID.test(input.id) || !isKind(kind)) return NextResponse.json({ error: "شناسه یا نوع پرونده معتبر نیست." }, { status: 400, headers: NO_STORE });
  const table = tableFor(kind);
  const { data: current, error: readError } = await context.supabase.from(table)
    .select("id,member_id").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (readError) return NextResponse.json({ error: "بررسی پرونده ناموفق بود." }, { status: 400, headers: NO_STORE });
  if (!current) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (input.action === "archive") {
    const { data, error } = await context.supabase.from(table).update({ status: "inactive" })
      .eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "غیرفعال‌سازی پرونده انجام نشد." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ archived: true }, { headers: NO_STORE });
  }

  const requestedMemberId = input.member_id == null || input.member_id === "" ? null : input.member_id;
  if (requestedMemberId !== null && (typeof requestedMemberId !== "string" || !UUID.test(requestedMemberId))) {
    return NextResponse.json({ error: "شناسه پرونده عضو معتبر نیست." }, { status: 400 });
  }
  if (current.member_id && requestedMemberId !== current.member_id) {
    return NextResponse.json({ error: "اتصال هویتی ثبت‌شده قابل تعویض از این فرم نیست؛ برای اصلاح هویت درخواست بررسی ثبت کنید." }, { status: 409 });
  }
  const effectiveMemberId = current.member_id ?? requestedMemberId;
  let linkedMember: { id: string; full_name: string; sport_type: string | null } | null = null;
  if (effectiveMemberId) {
    const { data: member, error: memberError } = await context.supabase.from("sports_members")
      .select("id,full_name,sport_type,status").eq("id", effectiveMemberId as string)
      .eq("tenant_id", context.tenantId).maybeSingle();
    if (memberError || !member) return NextResponse.json({ error: "پرونده عضو برای اتصال پیدا نشد." }, { status: 404 });
    if (member.status !== "active") return NextResponse.json({ error: "اتصال نقش تخصصی فقط به پرونده عضو فعال مجاز است." }, { status: 409 });
    linkedMember = member;
  }
  const fullName = linkedMember?.full_name ?? cleanText(input.full_name, 150);
  const sportType = linkedMember?.sport_type ?? cleanText(input.sport_type, 100);
  const code = cleanText(input.code, 100);
  const grade = cleanText(input.grade, 120);
  const validUntil = input.valid_until === "" || input.valid_until == null ? null : input.valid_until;
  const status = typeof input.status === "string" ? input.status : "active";
  const specialty = cleanText(input.specialty, 120);
  const rawSports = Array.isArray(input.permitted_sports) ? input.permitted_sports : [];
  if (!fullName || fullName.length < 2 || (validUntil !== null && !validDate(validUntil)) ||
      !STATUSES.includes(status as (typeof STATUSES)[number]) ||
      rawSports.length > 30 || rawSports.some((item) => typeof item !== "string" || item.trim().length > 100)) {
    return NextResponse.json({ error: "اطلاعات پرونده معتبر نیست." }, { status: 400 });
  }
  const permittedSports = [...new Set(rawSports.map((item) => (item as string).trim()).filter(Boolean))];
  if (current.member_id && linkedMember) {
    const { data: updatedMember, error: memberUpdateError } = await context.supabase.from("sports_members")
      .update({ full_name: fullName, sport_type: sportType, change_reason: kind === "coach" ? "ویرایش پرونده مربی" : "ویرایش پرونده داور" })
      .eq("id", current.member_id).eq("tenant_id", context.tenantId).select("id").maybeSingle();
    if (memberUpdateError || !updatedMember) return NextResponse.json({ error: "اصلاح مشخصات پرونده اصلی عضو ناموفق بود." }, { status: 400 });
  }
  const updates = {
    member_id: effectiveMemberId,
    full_name: fullName, sport_type: sportType, credential_number: code,
    credential_level: grade, category: kind === "coach" ? specialty : permittedSports.join("، ") || null,
    credential_valid_until: validUntil, status,
    ...(kind === "referee" ? { permitted_sports: permittedSports } : {}),
  };
  const { data, error } = await context.supabase.from(table).update(updates)
    .eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "ذخیره اصلاحات پرونده ناموفق بود." }, { status: 400 });
  return NextResponse.json({ updated: true }, { headers: NO_STORE });
}
