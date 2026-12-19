import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canCreateMember, canReadMembers, canUpdateMember, canDeleteMember } from "@/lib/tenancy/permissions";

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }
  if (!canReadMembers(context.role)) {
    return NextResponse.json({ error: "اجازه مشاهده فهرست اعضا را ندارید." }, { status: 403 });
  }

  const { data, error } = await context.supabase
    .from("sports_members")
    .select("id,full_name,sport_type,membership_number,category,status,identity_review_status,identity_review_note,identity_reviewed_at,membership_activated_at")
    .eq("tenant_id", context.tenantId)
    .order("full_name", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "دریافت اعضا ناموفق بود." }, { status: 500 });
  }

  return NextResponse.json(
    { members: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }
  if (!canCreateMember(context.role)) {
    return NextResponse.json({ error: "اجازه ثبت عضو را ندارید." }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات عضو معتبر نیست." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  if ("birth_date" in input || "phone" in input) {
    return NextResponse.json(
      { error: "اطلاعات خصوصی از این مسیر عمومی پذیرفته نمی‌شود." },
      { status: 400 },
    );
  }

  const fullName = input.full_name;
  if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 150) {
    return NextResponse.json({ error: "نام معتبر عضو الزامی است." }, { status: 400 });
  }

  const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
  if (sportType !== null && sportType.length > 100) {
    return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400 });
  }

  const membershipNumber = input.membership_number == null || input.membership_number === ""
    ? null
    : input.membership_number;
  if (membershipNumber !== null && (typeof membershipNumber !== "string" || membershipNumber.trim().length > 50)) {
    return NextResponse.json({ error: "شماره عضویت معتبر نیست." }, { status: 400 });
  }

  const category = input.category == null || input.category === "" ? null : input.category;
  if (category !== null && (typeof category !== "string" || category.trim().length > 100)) {
    return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
  const { data, error } = await context.supabase
    .from("sports_members")
    .insert({
      tenant_id: context.tenantId,
      full_name: fullName.trim(),
      sport_type: catalogue.label,
      sport_catalogue_id: catalogue.id,
      membership_number: typeof membershipNumber === "string" ? membershipNumber.trim() : null,
      category: typeof category === "string" ? category.trim() : null,
    })
    .select("id,full_name,sport_type,membership_number,category,status")
    .single();

  if (error) {
    return NextResponse.json({ error: "ثبت عضو ناموفق بود." }, { status: 400 });
  }

  return NextResponse.json(
    { member: data },
    { status: 201, headers: { "Cache-Control": "private, no-store" } },
  );
}


const MEMBER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdateMember(context.role)) return NextResponse.json({ error: "اجازه ویرایش پرونده عضو را ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !MEMBER_UUID.test(input.id)) return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400 });
  if (input.action === "identity_review") {
    if (!["pending", "verified", "needs_info", "rejected"].includes(String(input.review_status)) ||
        (input.note !== undefined && input.note !== null && typeof input.note !== "string") ||
        (input.activate !== undefined && typeof input.activate !== "boolean")) {
      return NextResponse.json({ error: "وضعیت بررسی هویت یا فرمان فعال‌سازی معتبر نیست." }, { status: 400 });
    }
    const note = typeof input.note === "string" ? input.note.trim() : "";
    if (note.length > 1000) return NextResponse.json({ error: "توضیح بررسی بیش از حد مجاز است." }, { status: 400 });
    const { data, error } = await context.supabase.rpc("review_sports_member_identity", {
      p_member_id: input.id,
      p_review_status: input.review_status,
      p_note: note || null,
      p_activate: input.activate === true,
    });
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
      return NextResponse.json({ error: status === 404 ? "پرونده در سازمان فعال پیدا نشد." : "ثبت بررسی هویت یا فعال‌سازی انجام نشد." }, { status });
    }
    return NextResponse.json({ identity_review: data }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if ("phone" in input || "birth_date" in input) return NextResponse.json({ error: "اطلاعات خصوصی از این مسیر پذیرفته نمی‌شود." }, { status: 400 });

  const updates: Record<string, string | null> = {};
  if ("full_name" in input) {
    if (typeof input.full_name !== "string" || input.full_name.trim().length < 2 || input.full_name.trim().length > 150)
      return NextResponse.json({ error: "نام معتبر الزامی است." }, { status: 400 });
    updates.full_name = input.full_name.trim();
  }
  if ("sport_type" in input) {
    if (input.sport_type !== null && (typeof input.sport_type !== "string" || input.sport_type.trim().length > 100))
      return NextResponse.json({ error: "رشته معتبر نیست." }, { status: 400 });
    updates.sport_type = typeof input.sport_type === "string" && input.sport_type.trim() ? input.sport_type.trim() : null;
  }
  if ("membership_number" in input) {
    if (input.membership_number !== null && (typeof input.membership_number !== "string" || input.membership_number.trim().length > 50))
      return NextResponse.json({ error: "شماره عضویت معتبر نیست." }, { status: 400 });
    updates.membership_number = typeof input.membership_number === "string" && input.membership_number.trim() ? input.membership_number.trim() : null;
  }
  if ("category" in input) {
    if (input.category !== null && (typeof input.category !== "string" || input.category.trim().length > 100))
      return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
    updates.category = typeof input.category === "string" && input.category.trim() ? input.category.trim() : null;
  }
  if ("status" in input) {
    if (!["inactive", "suspended"].includes(String(input.status)))
      return NextResponse.json({ error: "فعال‌سازی فقط از مسیر بررسی و تأیید هویت مجاز است." }, { status: 409 });
    updates.status = String(input.status);
  }
  if (!Object.keys(updates).length) return NextResponse.json({ error: "موردی برای ویرایش ارسال نشده است." }, { status: 400 });

  const { data, error } = await context.supabase.from("sports_members").update(updates)
    .eq("id", input.id).eq("tenant_id", context.tenantId)
    .select("id,full_name,sport_type,membership_number,category,status").maybeSingle();
  if (error) return NextResponse.json({ error: "ویرایش پرونده انجام نشد." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404 });
  return NextResponse.json({ member: data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canDeleteMember(context.role)) return NextResponse.json({ error: "اجازه بایگانی پرونده عضو را ندارید." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !MEMBER_UUID.test(id)) return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400 });

  // Archive instead of hard-delete so competition results, history and linked profiles remain intact.
  const { data, error } = await context.supabase.from("sports_members").update({ status: "inactive" })
    .eq("id", id).eq("tenant_id", context.tenantId)
    .select("id,status").maybeSingle();
  if (error) return NextResponse.json({ error: "بایگانی پرونده انجام نشد." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404 });
  return NextResponse.json({ archived: true, member: data }, { headers: { "Cache-Control": "private, no-store" } });
}
