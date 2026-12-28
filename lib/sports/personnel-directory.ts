import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import {
  canArchivePersonnel,
  canCreatePersonnel,
  canReadPersonnel,
  canUpdatePersonnel,
} from "@/lib/tenancy/permissions";

export type PersonnelKind = "coaches" | "referees";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type RecordBody = Record<string, unknown>;

function isRecord(value: unknown): value is RecordBody {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function optionalTextIsValid(value: unknown, max: number): boolean {
  return value === undefined || value === null || value === "" ||
    (typeof value === "string" && value.trim().length <= max);
}
function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function fieldsFor(kind: PersonnelKind) {
  return kind === "coaches"
    ? "id,tenant_id,member_id,coach_code,specialty,coaching_grade,certificate_valid_until,professional_status,created_at,updated_at"
    : "id,tenant_id,member_id,referee_code,referee_grade,permitted_sports,card_valid_until,activity_status,created_at,updated_at";
}

export async function listPersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadPersonnel(context.role)) return NextResponse.json({ error: "اجازه مشاهده این بانک اطلاعاتی را ندارید." }, { status: 403 });

  const result = kind === "coaches"
    ? await context.supabase.from("sports_coach_profiles").select(fieldsFor(kind)).eq("tenant_id", context.tenantId).order("created_at", { ascending: false })
    : await context.supabase.from("sports_referee_profiles").select(fieldsFor(kind)).eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (result.error) return NextResponse.json({ error: "دریافت فهرست ناموفق بود." }, { status: 500 });
  return NextResponse.json({ [kind]: result.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function createPersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreatePersonnel(context.role)) return NextResponse.json({ error: "اجازه ثبت این پرونده را ندارید." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.member_id !== "string" || !UUID.test(body.member_id) ||
      !optionalTextIsValid(body.credential_level, 120) ||
      !optionalTextIsValid(body.credential_number, 100) ||
      !optionalTextIsValid(body.category, 120) ||
      !optionalTextIsValid(body.notes, 1000)) {
    return NextResponse.json({ error: "انتخاب پرونده عضو و مشخصات تخصصی معتبر الزامی است." }, { status: 400 });
  }

  const { data: member, error: memberError } = await context.supabase.from("sports_members")
    .select("id,status").eq("id", body.member_id).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در همین سازمان پیدا نشد." }, { status: 404 });
  if (member.status !== "active") return NextResponse.json({ error: "اتصال نقش تخصصی فقط به پرونده عضو فعال مجاز است." }, { status: 409 });

  const validUntil = body.valid_until == null || body.valid_until === "" ? null : body.valid_until;
  if (validUntil !== null && (typeof validUntil !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil))) {
    return NextResponse.json({ error: "تاریخ اعتبار معتبر نیست." }, { status: 400 });
  }
  const code = nullableText(body.credential_number);
  const grade = nullableText(body.credential_level);
  const status = typeof body.status === "string" && ["active", "inactive"].includes(body.status) ? body.status : "active";
  const result = kind === "coaches"
    ? await context.supabase.from("sports_coach_profiles").insert({
        tenant_id: context.tenantId, member_id: member.id, coach_code: code,
        specialty: nullableText(body.category), coaching_grade: grade,
        certificate_valid_until: validUntil, professional_status: status,
      }).select(fieldsFor(kind)).single()
    : await context.supabase.from("sports_referee_profiles").insert({
        tenant_id: context.tenantId, member_id: member.id, referee_code: code,
        referee_grade: grade,
        permitted_sports: Array.isArray(body.permitted_sports) ? body.permitted_sports.filter((v): v is string => typeof v === "string") : [],
        card_valid_until: validUntil, activity_status: status,
      }).select(fieldsFor(kind)).single();
  if (result.error) return NextResponse.json({ error: result.error.code === "23505" ? "این عضو قبلاً در این بانک ثبت شده است." : "ثبت پرونده ناموفق بود." }, { status: result.error.code === "23505" ? 409 : 400 });
  return NextResponse.json({ [kind === "coaches" ? "coach" : "referee"]: result.data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function updatePersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdatePersonnel(context.role)) return NextResponse.json({ error: "اجازه ویرایش پرونده را ندارید." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400 });
  }
  if (body.status !== undefined && !["active", "inactive"].includes(String(body.status))) {
    return NextResponse.json({ error: "وضعیت پرونده معتبر نیست." }, { status: 400 });
  }
  if (body.status !== undefined && !canArchivePersonnel(context.role)) {
    return NextResponse.json({ error: "بایگانی یا بازگردانی پرونده فقط برای مالک یا مدیر مجاز است." }, { status: 403 });
  }
  if (!optionalTextIsValid(body.credential_level, 120) ||
      !optionalTextIsValid(body.credential_number, 100) ||
      !optionalTextIsValid(body.category, 120)) {
    return NextResponse.json({ error: "مشخصات پرونده معتبر نیستند." }, { status: 400 });
  }

  const currentResult = kind === "coaches"
    ? await context.supabase.from("sports_coach_profiles").select("id,member_id").eq("id", body.id).eq("tenant_id", context.tenantId).maybeSingle()
    : await context.supabase.from("sports_referee_profiles").select("id,member_id").eq("id", body.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentResult.error) return NextResponse.json({ error: "بررسی پرونده ناموفق بود." }, { status: 400 });
  if (!currentResult.data) return NextResponse.json({ error: "پرونده پیدا نشد." }, { status: 404 });

  const requestedMemberId = body.member_id === undefined
    ? currentResult.data.member_id
    : body.member_id === null || body.member_id === "" ? null : body.member_id;
  if (requestedMemberId !== null && (typeof requestedMemberId !== "string" || !UUID.test(requestedMemberId))) {
    return NextResponse.json({ error: "شناسه پرونده عضو معتبر نیست." }, { status: 400 });
  }
  if (currentResult.data.member_id && requestedMemberId !== currentResult.data.member_id) {
    return NextResponse.json({ error: "اتصال هویتی ثبت‌شده قابل تعویض یا حذف نیست؛ درخواست اصلاح هویت ثبت کنید." }, { status: 409 });
  }
  let linkedMemberId: string | null = currentResult.data.member_id;
  if (!currentResult.data.member_id && typeof requestedMemberId === "string") {
    const { data: member, error: memberError } = await context.supabase.from("sports_members")
      .select("id,status").eq("id", requestedMemberId).eq("tenant_id", context.tenantId).maybeSingle();
    if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در همین سازمان پیدا نشد." }, { status: 404 });
    if (member.status !== "active") return NextResponse.json({ error: "اتصال نقش تخصصی فقط به پرونده عضو فعال مجاز است." }, { status: 409 });
    linkedMemberId = member.id;
  }

  const result = kind === "coaches"
    ? await context.supabase.from("sports_coach_profiles").update({
        member_id: linkedMemberId,
        coach_code: nullableText(body.credential_number),
        specialty: nullableText(body.category),
        coaching_grade: nullableText(body.credential_level),
        ...(body.status !== undefined ? { professional_status: body.status } : {}),
      }).eq("id", body.id).eq("tenant_id", context.tenantId).select(fieldsFor(kind)).maybeSingle()
    : await context.supabase.from("sports_referee_profiles").update({
        member_id: linkedMemberId,
        referee_code: nullableText(body.credential_number),
        referee_grade: nullableText(body.credential_level),
        ...(body.status !== undefined ? { activity_status: body.status } : {}),
        ...(Array.isArray(body.permitted_sports) ? { permitted_sports: body.permitted_sports.filter((v): v is string => typeof v === "string") } : {}),
      }).eq("id", body.id).eq("tenant_id", context.tenantId).select(fieldsFor(kind)).maybeSingle();
  if (result.error) return NextResponse.json({ error: "ویرایش پرونده ناموفق بود." }, { status: 400 });
  if (!result.data) return NextResponse.json({ error: "پرونده پیدا نشد." }, { status: 404 });
  return NextResponse.json({ [kind === "coaches" ? "coach" : "referee"]: result.data }, { headers: { "Cache-Control": "private, no-store" } });
}
