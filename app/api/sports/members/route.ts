import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canArchiveMember, canCreateMember, canReadMembers, canUpdateMember } from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEMBER_FIELDS = "id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,created_at";

function recordBody(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validReason(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500;
}

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadMembers(context.role)) return NextResponse.json({ error: "اجازه مشاهده فهرست اعضا را ندارید." }, { status: 403 });

  const { data, error } = await context.supabase
    .from("sports_members")
    .select(MEMBER_FIELDS)
    .eq("tenant_id", context.tenantId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "دریافت اعضا ناموفق بود." }, { status: 500 });
  return NextResponse.json({ members: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateMember(context.role)) return NextResponse.json({ error: "اجازه ثبت عضو ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body)) return NextResponse.json({ error: "ساختار اطلاعات عضو معتبر نیست." }, { status: 400 });
  if ("birth_date" in body || "phone" in body) {
    return NextResponse.json({ error: "اطلاعات خصوصی از این مسیر عمومی پذیرفته نمی‌شود." }, { status: 400 });
  }
  if (typeof body.full_name !== "string" || body.full_name.trim().length < 2 || body.full_name.trim().length > 150) {
    return NextResponse.json({ error: "نام معتبر عضو الزامی است." }, { status: 400 });
  }
  const sportType = typeof body.sport_type === "string" ? body.sport_type.trim() : null;
  if (sportType !== null && sportType.length > 100) return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400 });
  const membershipNumber = body.membership_number == null || body.membership_number === "" ? null : body.membership_number;
  if (membershipNumber !== null && (typeof membershipNumber !== "string" || membershipNumber.trim().length > 50)) {
    return NextResponse.json({ error: "شماره عضویت معتبر نیست." }, { status: 400 });
  }
  const category = body.category == null || body.category === "" ? null : body.category;
  if (category !== null && (typeof category !== "string" || category.trim().length > 100)) {
    return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
  const { data, error } = await context.supabase.from("sports_members").insert({
    tenant_id: context.tenantId,
    full_name: body.full_name.trim(),
    sport_type: catalogue.label,
    sport_catalogue_id: catalogue.id,
    membership_number: typeof membershipNumber === "string" ? membershipNumber.trim() : null,
    category: typeof category === "string" ? category.trim() : null,
  }).select(MEMBER_FIELDS).single();

  if (error) return NextResponse.json({ error: "ثبت عضو ناموفق بود." }, { status: 400 });
  return NextResponse.json({ member: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdateMember(context.role)) return NextResponse.json({ error: "اجازه ویرایش پرونده عضو را ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body) || typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "شناسه عضو معتبر نیست." }, { status: 400 });
  }
  if ("birth_date" in body || "phone" in body) {
    return NextResponse.json({ error: "اطلاعات خصوصی از این مسیر ویرایش نمی‌شود." }, { status: 400 });
  }
  if (!validReason(body.change_reason)) return NextResponse.json({ error: "برای ثبت تاریخچه، دلیل تغییر (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
  if (body.status !== undefined && !["active", "inactive", "suspended"].includes(String(body.status))) {
    return NextResponse.json({ error: "وضعیت پرونده معتبر نیست." }, { status: 400 });
  }
  if (body.status !== undefined && body.status !== "active" && !canArchiveMember(context.role)) {
    return NextResponse.json({ error: "غیرفعال‌سازی یا بایگانی پرونده فقط برای مدیر مجاز است." }, { status: 403 });
  }

  const updates: Record<string, unknown> = { change_reason: body.change_reason.trim() };
  if (body.full_name !== undefined) {
    if (typeof body.full_name !== "string" || body.full_name.trim().length < 2 || body.full_name.trim().length > 150) {
      return NextResponse.json({ error: "نام معتبر نیست." }, { status: 400 });
    }
    updates.full_name = body.full_name.trim();
  }
  if (body.sport_type !== undefined || body.sport_catalogue_id !== undefined) {
    const sportType = typeof body.sport_type === "string" ? body.sport_type.trim() : null;
    if (sportType !== null && sportType.length > 100) return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400 });
    const catalogue = await resolveSportCatalogueSelection(context.supabase, body.sport_catalogue_id, sportType);
    if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
    updates.sport_type = catalogue.label;
    updates.sport_catalogue_id = catalogue.id;
  }
  if (body.membership_number !== undefined) {
    if (body.membership_number !== null && (typeof body.membership_number !== "string" || body.membership_number.trim().length > 50)) {
      return NextResponse.json({ error: "شماره عضویت معتبر نیست." }, { status: 400 });
    }
    updates.membership_number = typeof body.membership_number === "string" && body.membership_number.trim() ? body.membership_number.trim() : null;
  }
  if (body.category !== undefined) {
    if (body.category !== null && (typeof body.category !== "string" || body.category.trim().length > 100)) {
      return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
    }
    updates.category = typeof body.category === "string" && body.category.trim() ? body.category.trim() : null;
  }
  if (body.status !== undefined) updates.status = body.status;
  if (Object.keys(updates).length === 1) return NextResponse.json({ error: "موردی برای ویرایش انتخاب نشده است." }, { status: 400 });

  const { data, error } = await context.supabase.from("sports_members").update(updates)
    .eq("id", body.id).eq("tenant_id", context.tenantId).select(MEMBER_FIELDS).maybeSingle();
  if (error) return NextResponse.json({ error: "ویرایش عضو ناموفق بود؛ مجوز پایگاه‌داده و migrationهای محیط را بررسی کنید." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "پرونده عضو پیدا نشد." }, { status: 404 });
  return NextResponse.json({ member: data }, { headers: { "Cache-Control": "private, no-store" } });
}
