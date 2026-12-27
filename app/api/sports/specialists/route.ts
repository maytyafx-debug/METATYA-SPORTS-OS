import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const KINDS = ["coach", "referee"] as const;
type SpecialistKind = (typeof KINDS)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ["active", "inactive"] as const;
const NO_STORE = { "Cache-Control": "private, no-store" };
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
    id: row.id, member_id: row.member_id, coach_code: row.coach_code,
    specialty: row.specialty, coaching_grade: row.coaching_grade,
    certificate_valid_until: row.certificate_valid_until, professional_status: row.professional_status,
    created_at: row.created_at, sports_members: person,
  } : {
    id: row.id, member_id: row.member_id, referee_code: row.referee_code,
    referee_grade: row.referee_grade, permitted_sports: row.permitted_sports ?? [],
    card_valid_until: row.card_valid_until, activity_status: row.activity_status,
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
    ? "id,tenant_id,member_id,coach_code,specialty,coaching_grade,certificate_valid_until,professional_status,created_at"
    : "id,tenant_id,member_id,referee_code,referee_grade,permitted_sports,card_valid_until,activity_status,created_at";
  let rows: Array<Record<string, unknown>> = [];
  if (kind === "coach") {
    const result = await context.supabase.from("sports_coach_profiles").select(fields)
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (result.error) return NextResponse.json({ error: "دریافت پرونده‌ها ناموفق بود." }, { status: 500, headers: NO_STORE });
    rows = (result.data ?? []) as unknown as Array<Record<string, unknown>>;
  } else {
    const result = await context.supabase.from("sports_referee_profiles").select(fields)
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (result.error) return NextResponse.json({ error: "دریافت پرونده‌ها ناموفق بود." }, { status: 500, headers: NO_STORE });
    rows = (result.data ?? []) as unknown as Array<Record<string, unknown>>;
  }
  const memberIds = [...new Set(rows.map((row: Record<string, unknown>) => row.member_id)
    .filter((id: unknown): id is string => typeof id === "string"))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members").select("id,full_name,sport_type")
        .eq("tenant_id", context.tenantId).is("merged_into_member_id", null).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "اتصال پرونده متخصصان به بانک اعضا ناموفق بود." }, { status: 500, headers: NO_STORE });
  const memberMap = new Map((members ?? []).map((member) => [member.id, member]));
  rows = rows.filter((row: Record<string, unknown>) => typeof row.member_id !== "string" || memberMap.has(row.member_id));
  return NextResponse.json({
    specialists: rows.map((row: Record<string, unknown>) =>
      mapRow(row, kind, typeof row.member_id === "string" ? memberMap.get(row.member_id) ?? null : null)),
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
    .select("id,full_name,sport_type,status").eq("id", input.member_id).eq("tenant_id", context.tenantId).is("merged_into_member_id", null).maybeSingle();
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
  const memberId = member.id;
  const { data: profileId, error } = await context.supabase.rpc("create_sports_specialist", {
    p_tenant_id: context.tenantId,
    p_kind: kind,
    p_full_name: member.full_name,
    p_phone: null,
    p_sport_type: member.sport_type,
    p_profile: {
      code, specialty, grade, valid_until: validUntil, status,
      permitted_sports: permittedSports,
    },
    p_member_id: memberId,
  });
  if (error || !profileId) return NextResponse.json({
    error: error?.code === "23505" ? "این شخص قبلاً در این بانک تخصصی ثبت شده است." : "ثبت پرونده متخصص ناموفق بود.",
  }, { status: error?.code === "23505" ? 409 : 400, headers: NO_STORE });
  return NextResponse.json({ profile_id: profileId, member_id: memberId }, { status: 201, headers: NO_STORE });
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
  const currentResult = kind === "coach"
    ? await context.supabase.from("sports_coach_profiles").select("id,member_id").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle()
    : await context.supabase.from("sports_referee_profiles").select("id,member_id").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  const { data: current, error: readError } = currentResult;
  if (readError) return NextResponse.json({ error: "بررسی پرونده ناموفق بود." }, { status: 400, headers: NO_STORE });
  if (!current) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (current.member_id) {
    const { data: activeMember, error: activeMemberError } = await context.supabase.from("sports_members")
      .select("id").eq("id", current.member_id).eq("tenant_id", context.tenantId)
      .is("merged_into_member_id", null).maybeSingle();
    if (activeMemberError) return NextResponse.json({ error: "بررسی پرونده مرجع ناموفق بود." }, { status: 500, headers: NO_STORE });
    if (!activeMember) return NextResponse.json({ error: "این نقش به پرونده ادغام‌شده متصل است و فقط در تاریخچه نگهداری می‌شود." }, { status: 409, headers: NO_STORE });
  }
  if (input.action === "archive") {
    const archiveResult = kind === "coach"
      ? await context.supabase.from("sports_coach_profiles").update({ professional_status: "inactive" }).eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle()
      : await context.supabase.from("sports_referee_profiles").update({ activity_status: "inactive" }).eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle();
    const { data, error } = archiveResult;
    if (error || !data) return NextResponse.json({ error: "غیرفعال‌سازی پرونده انجام نشد." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ archived: true }, { headers: NO_STORE });
  }

  const requestedMemberId = input.member_id == null || input.member_id === "" ? null : input.member_id;
  if (requestedMemberId !== null && (typeof requestedMemberId !== "string" || !UUID.test(requestedMemberId))) {
    return NextResponse.json({ error: "شناسه پرونده عضو معتبر نیست." }, { status: 400 });
  }
  if (input.member_id !== undefined && current.member_id && requestedMemberId !== current.member_id) {
    return NextResponse.json({ error: "اتصال هویتی ثبت‌شده قابل تعویض از این فرم نیست؛ برای اصلاح هویت درخواست بررسی ثبت کنید." }, { status: 409 });
  }
  const effectiveMemberId = current.member_id ?? requestedMemberId;
  if (!effectiveMemberId) {
    return NextResponse.json({ error: "برای ذخیره پرونده متخصص، اتصال به یک عضو فعال الزامی است." }, { status: 400, headers: NO_STORE });
  }
  let linkedMember: { id: string; full_name: string; sport_type: string | null } | null = null;
  if (effectiveMemberId) {
    const { data: member, error: memberError } = await context.supabase.from("sports_members")
      .select("id,full_name,sport_type,status").eq("id", effectiveMemberId as string)
      .eq("tenant_id", context.tenantId).is("merged_into_member_id", null).maybeSingle();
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
  const updateResult = kind === "coach"
    ? await context.supabase.from("sports_coach_profiles").update({
        member_id: effectiveMemberId, coach_code: code, specialty, coaching_grade: grade,
        certificate_valid_until: validUntil, professional_status: status,
      }).eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle()
    : await context.supabase.from("sports_referee_profiles").update({
        member_id: effectiveMemberId, referee_code: code, referee_grade: grade,
        permitted_sports: permittedSports, card_valid_until: validUntil, activity_status: status,
      }).eq("id", input.id).eq("tenant_id", context.tenantId).select("id").maybeSingle();
  const { data, error } = updateResult;
  if (error || !data) return NextResponse.json({ error: "ذخیره اصلاحات پرونده ناموفق بود." }, { status: 400 });
  return NextResponse.json({ updated: true }, { headers: NO_STORE });
}
