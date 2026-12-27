import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import {
  canArchivePersonnel,
  canCreatePersonnel,
  canReadPersonnel,
  canUpdatePersonnel,
} from "@/lib/tenancy/permissions";

export type PersonnelKind = "coaches" | "referees";
const TABLES = { coaches: "sports_coaches", referees: "sports_referees" } as const;
const FIELDS = "id,member_id,full_name,sport_catalogue_id,sport_type,credential_level,credential_number,category,notes,status,created_at,updated_at";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RecordBody = Record<string, unknown>;
function isRecord(value: unknown): value is RecordBody {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function validReason(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500;
}
function optionalTextIsValid(value: unknown, max: number): boolean {
  return value === undefined || value === null || value === "" ||
    (typeof value === "string" && value.trim().length <= max);
}
function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function listPersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadPersonnel(context.role)) return NextResponse.json({ error: "اجازه مشاهده این بانک اطلاعاتی را ندارید." }, { status: 403 });

  const { data, error } = await context.supabase.from(TABLES[kind]).select(FIELDS)
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "دریافت فهرست ناموفق بود." }, { status: 500 });
  return NextResponse.json({ [kind]: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function createPersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreatePersonnel(context.role)) return NextResponse.json({ error: "اجازه ثبت این پرونده را ندارید." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.full_name !== "string" ||
      body.full_name.trim().length < 2 || body.full_name.trim().length > 150 ||
      (body.sport_type !== undefined && body.sport_type !== null && typeof body.sport_type !== "string") ||
      !optionalTextIsValid(body.credential_level, 120) ||
      !optionalTextIsValid(body.credential_number, 100) ||
      !optionalTextIsValid(body.category, 100) ||
      !optionalTextIsValid(body.notes, 1000)) {
    return NextResponse.json({ error: "نام، رشته و مشخصات پرونده معتبر نیستند." }, { status: 400 });
  }

  const sportType = nullableText(body.sport_type);
  if (!sportType && !body.sport_catalogue_id) {
    return NextResponse.json({ error: "برای ثبت پرونده، رشته ورزشی را انتخاب یا وارد کنید." }, { status: 400 });
  }
  const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
  const memberId = body.member_id == null || body.member_id === "" ? null : body.member_id;
  if (memberId !== null && (typeof memberId !== "string" || !UUID.test(memberId))) {
    return NextResponse.json({ error: "شناسه پرونده عضو معتبر نیست." }, { status: 400 });
  }
  if (typeof memberId === "string") {
    const { data: member, error: memberError } = await context.supabase.from("sports_members")
      .select("id").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
    if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در همین سازمان پیدا نشد." }, { status: 404 });
  }

  const { data, error } = await context.supabase.from(TABLES[kind]).insert({
    tenant_id: context.tenantId,
    member_id: memberId,
    full_name: body.full_name.trim(),
    sport_catalogue_id: catalogue.id,
    sport_type: catalogue.label,
    credential_level: nullableText(body.credential_level),
    credential_number: nullableText(body.credential_number),
    category: nullableText(body.category),
    notes: nullableText(body.notes),
  }).select(FIELDS).single();
  if (error) return NextResponse.json({ error: "ثبت پرونده ناموفق بود؛ مجوزها و migration محیط را بررسی کنید." }, { status: 400 });
  return NextResponse.json({ [kind === "coaches" ? "coach" : "referee"]: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function updatePersonnel(request: NextRequest, kind: PersonnelKind) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdatePersonnel(context.role)) return NextResponse.json({ error: "اجازه ویرایش پرونده را ندارید." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400 });
  }
  if (!validReason(body.change_reason)) return NextResponse.json({ error: "برای ثبت تاریخچه، دلیل تغییر (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
  if (body.status !== undefined && !["active", "inactive"].includes(String(body.status))) {
    return NextResponse.json({ error: "وضعیت پرونده معتبر نیست." }, { status: 400 });
  }
  if (body.status !== undefined && !canArchivePersonnel(context.role)) {
    return NextResponse.json({ error: "بایگانی یا بازگردانی پرونده فقط برای مالک یا مدیر مجاز است." }, { status: 403 });
  }
  if ((body.sport_type !== undefined && body.sport_type !== null && typeof body.sport_type !== "string") ||
      !optionalTextIsValid(body.credential_level, 120) ||
      !optionalTextIsValid(body.credential_number, 100) ||
      !optionalTextIsValid(body.category, 100) ||
      !optionalTextIsValid(body.notes, 1000) ||
      (body.full_name !== undefined && (typeof body.full_name !== "string" || body.full_name.trim().length < 2 || body.full_name.trim().length > 150))) {
    return NextResponse.json({ error: "مشخصات پرونده معتبر نیستند." }, { status: 400 });
  }

  const updates: Record<string, unknown> = { change_reason: body.change_reason.trim() };
  if (body.member_id !== undefined) {
    const memberId = body.member_id == null || body.member_id === "" ? null : body.member_id;
    if (memberId !== null && (typeof memberId !== "string" || !UUID.test(memberId))) {
      return NextResponse.json({ error: "شناسه پرونده عضو معتبر نیست." }, { status: 400 });
    }
    if (typeof memberId === "string") {
      const { data: member, error: memberError } = await context.supabase.from("sports_members")
        .select("id").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
      if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در همین سازمان پیدا نشد." }, { status: 404 });
    }
    updates.member_id = memberId;
  }
  if (body.full_name !== undefined) updates.full_name = (body.full_name as string).trim();
  if (body.sport_type !== undefined || body.sport_catalogue_id !== undefined) {
    const sportType = nullableText(body.sport_type);
    const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
    if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
    updates.sport_catalogue_id = catalogue.id;
    updates.sport_type = catalogue.label;
  }
  for (const field of ["credential_level", "credential_number", "category", "notes"] as const) {
    if (body[field] !== undefined) updates[field] = nullableText(body[field]);
  }
  if (body.status !== undefined) updates.status = body.status;
  if (Object.keys(updates).length === 1) return NextResponse.json({ error: "موردی برای ویرایش انتخاب نشده است." }, { status: 400 });

  const { data, error } = await context.supabase.from(TABLES[kind]).update(updates)
    .eq("id", body.id).eq("tenant_id", context.tenantId).select(FIELDS).maybeSingle();
  if (error) return NextResponse.json({ error: "ویرایش پرونده ناموفق بود؛ مجوزها و migration محیط را بررسی کنید." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "پرونده پیدا نشد." }, { status: 404 });
  return NextResponse.json({ [kind === "coaches" ? "coach" : "referee"]: data }, { headers: { "Cache-Control": "private, no-store" } });
}
