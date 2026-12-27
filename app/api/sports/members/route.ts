import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canArchiveMember, canCreateMember, canReadMembers, canUpdateMember } from "@/lib/tenancy/permissions";

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }
  if (!canReadMembers(context.role)) {
    return NextResponse.json({ error: "اجازه مشاهده فهرست اعضا را ندارید." }, { status: 403 });
  }

  const privateMemberId = req.nextUrl.searchParams.get("private_profile_id");
  if (privateMemberId) {
    if (!MEMBER_UUID.test(privateMemberId) || !["owner", "admin"].includes(context.role)) {
      return NextResponse.json({ error: "اجازه مشاهده اطلاعات خصوصی این پرونده را ندارید." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
    }
    const { data, error } = await context.supabase.rpc("get_sports_member_private_profile", {
      p_member_id: privateMemberId, p_tenant_id: context.tenantId,
    });
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
      return NextResponse.json({ error: "دریافت اطلاعات خصوصی پرونده انجام نشد." }, { status, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ private_profile: data }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error } = await context.supabase
    .from("sports_members")
    .select("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,identity_review_status,identity_review_note,identity_reviewed_at,membership_activated_at")
    .eq("tenant_id", context.tenantId)
    .is("merged_into_member_id", null)
    .order("full_name", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "دریافت اعضا ناموفق بود." }, { status: 500 });
  }

  if (req.nextUrl.searchParams.get("include_private_counties") === "true") {
    if (!["owner", "admin"].includes(context.role)) {
      return NextResponse.json({ error: "مشاهده شهرستان پرونده‌ها فقط برای مدیر یا مالک سازمان مجاز است." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
    }
    const privateProfiles = await Promise.all((data ?? []).map(async (member) => {
      const { data: profile, error: profileError } = await context.supabase.rpc("get_sports_member_private_profile", {
        p_member_id: member.id,
        p_tenant_id: context.tenantId,
      });
      if (profileError) return { member_id: member.id, county: null, failed: true };
      const row = Array.isArray(profile) ? profile[0] : profile;
      return { member_id: member.id, county: typeof row?.county === "string" ? row.county : null, failed: false };
    }));
    if (privateProfiles.some((profile) => profile.failed)) {
      return NextResponse.json({ error: "دریافت نام شهرستان برخی پرونده‌ها ناموفق بود؛ اطلاعات خصوصی به‌صورت ناقص نمایش داده نمی‌شود." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json(
      { members: data ?? [], private_profiles: privateProfiles.map(({ member_id, county }) => ({ member_id, county })) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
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
  if ("birth_date" in input) {
    return NextResponse.json({ error: "تاریخ تولد از این مسیر پذیرفته نمی‌شود." }, { status: 400 });
  }
  const phone = input.phone == null || input.phone === "" ? null : input.phone;
  const county = input.county == null || input.county === "" ? null : input.county;
  const nationalId = input.national_id == null || input.national_id === "" ? null : String(input.national_id)
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  if (phone !== null && (typeof phone !== "string" || phone.trim().length > 30)) return NextResponse.json({ error: "شماره تلفن معتبر نیست." }, { status: 400 });
  if (county !== null && (typeof county !== "string" || county.trim().length > 100)) return NextResponse.json({ error: "نام شهرستان معتبر نیست." }, { status: 400 });
  if (nationalId !== null && !/^\d{10}$/.test(nationalId)) return NextResponse.json({ error: "کد ملی باید دقیقاً ۱۰ رقم باشد." }, { status: 400 });
  if ((phone !== null || county !== null || nationalId !== null) && !["owner", "admin"].includes(context.role)) {
    return NextResponse.json({ error: "ثبت اطلاعات خصوصی فقط برای مدیر یا مالک سازمان مجاز است." }, { status: 403 });
  }

  const fullName = input.full_name;
  if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 150) {
    return NextResponse.json({ error: "نام معتبر عضو الزامی است." }, { status: 400 });
  }

  const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
  if (sportType !== null && sportType.length > 100) {
    return NextResponse.json({ error: "نام رشته بیش از حد طولانی است." }, { status: 400 });
  }

  if ("membership_number" in input) {
    return NextResponse.json({ error: "شماره عضویت توسط سامانه تولید می‌شود و ورود دستی مجاز نیست." }, { status: 400 });
  }

  const category = input.category == null || input.category === "" ? null : input.category;
  if (category !== null && (typeof category !== "string" || category.trim().length > 100)) {
    return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, sportType);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });

  const { data: created, error } = await context.supabase.rpc("create_sports_member_record", {
    p_tenant_id: context.tenantId,
    p_full_name: fullName.trim(),
    p_sport_type: catalogue.label,
    p_sport_catalogue_id: catalogue.id,
    p_category: typeof category === "string" ? category.trim() : null,
    p_phone: typeof phone === "string" ? phone.trim() : null,
    p_county: typeof county === "string" ? county.trim() : null,
    p_national_id: nationalId,
    p_confirm_distinct_person: input.confirm_distinct_person === true,
  });

  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "23505" ? 409 : 400;
    const message = error.message?.includes("checksum")
      ? "کد ملی از نظر رقم کنترل معتبر نیست."
      : error.message?.includes("already assigned")
        ? "این شناسه ملی قبلاً به پرونده مرجع دیگری متصل است."
        : "ثبت یکپارچه پرونده انجام نشد؛ هیچ پرونده ناقصی ایجاد نشده است.";
    return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
  }

  const result = created as {
    created?: boolean;
    member?: Record<string, unknown>;
    privateProfileSaved?: boolean;
    duplicateCandidates?: Array<Record<string, unknown>>;
    exactIdentityMatch?: boolean;
  };
  if (result?.created !== true) {
    const exactIdentityMatch = result?.exactIdentityMatch === true;
    return NextResponse.json({
      error: exactIdentityMatch
        ? "این شناسه ملی قبلاً به پرونده مرجع دیگری متصل است؛ همان پرونده را انتخاب کنید."
        : "نام مشابه در بانک مرجع وجود دارد؛ پرونده موجود را انتخاب کنید یا پس از بررسی تأیید کنید که شخص جدیدی است.",
      duplicateCandidates: result?.duplicateCandidates ?? [],
    }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  return NextResponse.json(
    { member: result.member, privateProfileSaved: result.privateProfileSaved === true },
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

  const { data: canonicalMember, error: canonicalMemberError } = await context.supabase
    .from("sports_members").select("id")
    .eq("id", input.id).eq("tenant_id", context.tenantId)
    .is("merged_into_member_id", null).maybeSingle();
  if (canonicalMemberError) return NextResponse.json({ error: "بررسی پرونده مرجع ناموفق بود." }, { status: 500 });
  if (!canonicalMember) return NextResponse.json({ error: "پرونده مرجع فعال در سازمان جاری پیدا نشد." }, { status: 404 });
  if (input.action === "private_profile") {
    if (!["owner", "admin"].includes(context.role)) {
      return NextResponse.json({ error: "مدیریت اطلاعات خصوصی فقط برای مدیر یا مالک سازمان مجاز است." }, { status: 403 });
    }
    const phone = input.phone == null || input.phone === "" ? null : input.phone;
    const county = input.county == null || input.county === "" ? null : input.county;
    const nationalId = input.national_id == null || input.national_id === "" ? null : String(input.national_id)
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
    if ((phone !== null && (typeof phone !== "string" || phone.trim().length > 30)) ||
        (county !== null && (typeof county !== "string" || county.trim().length > 100)) ||
        (nationalId !== null && !/^\d{10}$/.test(nationalId))) {
      return NextResponse.json({ error: "تلفن، شهرستان یا کد ملی معتبر نیست؛ کد ملی باید ۱۰ رقم باشد." }, { status: 400 });
    }
    const { data, error } = await context.supabase.rpc("save_sports_member_private_profile", {
      p_member_id: input.id, p_tenant_id: context.tenantId,
      p_phone: typeof phone === "string" ? phone.trim() : null,
      p_county: typeof county === "string" ? county.trim() : null,
      p_national_id: nationalId,
    });
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
      return NextResponse.json({ error: "ذخیره اطلاعات خصوصی پرونده انجام نشد." }, { status });
    }
    return NextResponse.json({ private_profile: data }, { headers: { "Cache-Control": "private, no-store" } });
  }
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
      p_tenant_id: context.tenantId,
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
  if ("sport_type" in input || "sport_catalogue_id" in input) {
    const sportType = typeof input.sport_type === "string" ? input.sport_type.trim() : null;
    if (sportType !== null && sportType.length > 100)
      return NextResponse.json({ error: "رشته معتبر نیست." }, { status: 400 });
    const catalogue = await resolveSportCatalogueSelection(
      context.supabase,
      input.sport_catalogue_id,
      sportType,
    );
    if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400 });
    updates.sport_type = catalogue.label;
    updates.sport_catalogue_id = catalogue.id;
  }
  if ("membership_number" in input) {
    return NextResponse.json({ error: "شماره عضویت سیستمی است و قابل ویرایش دستی نیست." }, { status: 409 });
  }
  if ("category" in input) {
    if (input.category !== null && (typeof input.category !== "string" || input.category.trim().length > 100))
      return NextResponse.json({ error: "رده معتبر نیست." }, { status: 400 });
    updates.category = typeof input.category === "string" && input.category.trim() ? input.category.trim() : null;
  }
  if ("status" in input) {
    if (!["inactive", "suspended"].includes(String(input.status)))
      return NextResponse.json({ error: "فعال‌سازی فقط از مسیر بررسی و تأیید هویت مجاز است." }, { status: 409 });
    if (Object.keys(updates).length > 0) {
      return NextResponse.json({ error: "تغییر وضعیت عضویت باید جدا از ویرایش مشخصات انجام شود." }, { status: 400 });
    }
    const { data, error } = await context.supabase.rpc("set_sports_member_status", {
      p_member_id: input.id,
      p_tenant_id: context.tenantId,
      p_status: input.status,
      p_note: typeof input.note === "string" ? input.note.trim().slice(0, 1000) : null,
    });
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
      return NextResponse.json({ error: status === 404 ? "پرونده در سازمان فعال پیدا نشد." : "تغییر وضعیت عضویت ثبت نشد." }, { status });
    }
    return NextResponse.json({ member: data }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (!Object.keys(updates).length) return NextResponse.json({ error: "موردی برای ویرایش ارسال نشده است." }, { status: 400 });
  // The database audit trigger requires a reason for every material member update.
  updates.change_reason = "ویرایش پرونده از پنل مدیریت";

  const { data, error } = await context.supabase.from("sports_members").update(updates)
    .eq("id", input.id).eq("tenant_id", context.tenantId).is("merged_into_member_id", null)
    .select("id,full_name,sport_type,membership_number,category,status").maybeSingle();
  if (error) return NextResponse.json({ error: "ویرایش پرونده انجام نشد." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404 });
  return NextResponse.json({ member: data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canArchiveMember(context.role)) return NextResponse.json({ error: "اجازه بایگانی پرونده عضو را ندارید." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !MEMBER_UUID.test(id)) return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400 });

  const { data: canonicalMember, error: canonicalMemberError } = await context.supabase
    .from("sports_members").select("id")
    .eq("id", id).eq("tenant_id", context.tenantId)
    .is("merged_into_member_id", null).maybeSingle();
  if (canonicalMemberError) return NextResponse.json({ error: "بررسی پرونده مرجع ناموفق بود." }, { status: 500 });
  if (!canonicalMember) return NextResponse.json({ error: "پرونده مرجع فعال در سازمان جاری پیدا نشد." }, { status: 404 });

  // Archive through the audited status RPC; never update status directly from the API.
  const { data, error } = await context.supabase.rpc("set_sports_member_status", {
    p_member_id: id,
    p_tenant_id: context.tenantId,
    p_status: "inactive",
    p_note: "بایگانی پرونده از پنل مدیریت",
  });
  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: status === 404 ? "پرونده در سازمان فعال پیدا نشد." : "بایگانی پرونده انجام نشد." }, { status });
  }
  return NextResponse.json({ archived: true, member: data }, { headers: { "Cache-Control": "private, no-store" } });
}
