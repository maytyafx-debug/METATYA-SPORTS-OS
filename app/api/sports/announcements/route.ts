import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const categories = new Set(["news", "notice", "general"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مدیریت اطلاعیه‌ها را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const authResult = await managerContext(request);
  if (!authResult.context) return authResult.response!;
  const context = authResult.context;
  const baseColumns = "id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at";
  const withImage = await context.supabase.from("sports_public_announcements")
    .select(baseColumns + ",image_path")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  let announcementRows: unknown[] = (withImage.data ?? []) as unknown[];
  let readError = withImage.error;
  if (readError && (readError.code === "42703" || readError.code === "PGRST204" || readError.code === "PGRST_SCHEMA_CACHE")) {
    const legacy = await context.supabase.from("sports_public_announcements")
      .select(baseColumns)
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
    announcementRows = (legacy.data ?? []) as unknown[];
    readError = legacy.error;
  }
  if (readError) return NextResponse.json({ error: "دریافت اطلاعیه‌ها ناموفق بود. کد خطا: " + (readError.code || "UNKNOWN") }, { status: 500, headers: noStore });
  return NextResponse.json({ announcements: announcementRows }, { headers: noStore });
}

function parseContent(input: Record<string, unknown>) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  const category = typeof input.category === "string" ? input.category : "general";
  const startsAt = input.starts_at == null || input.starts_at === "" ? null : String(input.starts_at);
  const expiresAt = input.expires_at == null || input.expires_at === "" ? null : String(input.expires_at);
  if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 ||
      body.length < 3 || body.length > 12000 || !categories.has(category) ||
      (startsAt !== null && Number.isNaN(Date.parse(startsAt))) ||
      (expiresAt !== null && Number.isNaN(Date.parse(expiresAt))) ||
      (startsAt !== null && expiresAt !== null && Date.parse(expiresAt) <= Date.parse(startsAt))) return null;
  return {
    title, summary, body, category,
    starts_at: startsAt ? new Date(startsAt).toISOString() : null,
    expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
  };
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const fields = parseContent(raw as Record<string, unknown>);
  if (!fields) return NextResponse.json({ error: "عنوان، خلاصه، متن، دسته یا بازه زمانی معتبر نیست." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_public_announcements").insert({
    tenant_id: context.tenantId, ...fields, created_by: context.user.id,
  }).select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at").single();
  if (error) {
    const code = error.code || "UNKNOWN";
    if (code === "42501") return NextResponse.json({ error: "مجوز ثبت محتوا برای این سازمان تأیید نشد؛ نقش مالک یا مدیر سازمان را بررسی کنید." }, { status: 403, headers: noStore });
    if (code === "23503" || code === "23514" || code === "22P02") return NextResponse.json({ error: "اطلاعات ثبت محتوا با ساختار پایگاه داده سازگار نیست. کد خطا: " + code }, { status: 400, headers: noStore });
    if (code === "42703" || code === "PGRST204" || code === "PGRST_SCHEMA_CACHE") return NextResponse.json({ error: "ساختار ماژول محتوا نیازمند اجرای مهاجرت تکمیلی است. کد خطا: " + code }, { status: 503, headers: noStore });
    return NextResponse.json({ error: "ثبت اطلاعیه انجام نشد. کد خطا: " + code }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ announcement: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== "string" || !uuid.test(input.id)) return NextResponse.json({ error: "شناسه محتوا معتبر نیست." }, { status: 400, headers: noStore });

  if (typeof input.publish === "boolean") {
    const { data, error } = await context.supabase.rpc("set_sports_announcement_publication", {
      p_tenant_id: context.tenantId, p_announcement_id: input.id, p_publish: input.publish,
    });
    if (error) {
      const code = error.code;
      if (code === "42501") return NextResponse.json({ error: "مجوز انتشار برای این سازمان تأیید نشد؛ نقش مالک یا مدیر سازمان را بررسی کنید." }, { status: 403, headers: noStore });
      if (code === "28000" || code === "PGRST301") return NextResponse.json({ error: "نشست کاربری معتبر نیست؛ دوباره وارد حساب شوید." }, { status: 401, headers: noStore });
      if (code === "PGRST202" || code === "42883") return NextResponse.json({ error: "سرویس انتشار در پایگاه داده نصب یا همگام‌سازی نشده است." }, { status: 503, headers: noStore });
      return NextResponse.json({ error: "عملیات انتشار در پایگاه داده انجام نشد. کد خطا: " + (code || "UNKNOWN") }, { status: 500, headers: noStore });
    }
    const publication = Array.isArray(data) ? data[0] : data;
    if (!publication) return NextResponse.json({ error: "اطلاعیه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
    return NextResponse.json({ publication }, { headers: noStore });
  }

  const fields = parseContent(input);
  if (!fields) return NextResponse.json({ error: "عنوان، خلاصه، متن، دسته یا بازه زمانی معتبر نیست." }, { status: 400, headers: noStore });
  const imagePath = input.image_path == null || input.image_path === "" ? null : String(input.image_path);
  if (imagePath !== null && (imagePath.length > 500 || !imagePath.startsWith(context.tenantId + "/" + input.id + "/") || imagePath.includes(".."))) {
    return NextResponse.json({ error: "مسیر تصویر معتبر نیست." }, { status: 400, headers: noStore });
  }
  const updateFields = {
    ...fields,
    ...(imagePath ? { image_path: imagePath } : {}),
    updated_at: new Date().toISOString(),
  };
  const columns = "id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at";
  const { data, error } = await context.supabase.from("sports_public_announcements")
    .update(updateFields)
    .eq("id", input.id).eq("tenant_id", context.tenantId)
    .select(columns + (imagePath ? ",image_path" : "")).maybeSingle();
  if (error) {
    const code = error.code || "UNKNOWN";
    if (imagePath && (code === "42703" || code === "PGRST204" || code === "PGRST_SCHEMA_CACHE")) {
      return NextResponse.json({ error: "ذخیره متن انجام شد، اما ستون تصویر هنوز در پایگاه داده نصب نشده است. اجرای مهاجرت تصویر لازم است." }, { status: 503, headers: noStore });
    }
    return NextResponse.json({ error: "ذخیره اصلاحات انجام نشد. کد خطا: " + code }, { status: 400, headers: noStore });
  }
  if (!data) return NextResponse.json({ error: "محتوا در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ announcement: data }, { headers: noStore });
}


export async function DELETE(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuid.test(id)) {
    return NextResponse.json({ error: "شناسه پیش‌نویس معتبر نیست." }, { status: 400, headers: noStore });
  }

  const base = context.supabase.from("sports_public_announcements");
  let draft: { id: string; image_path?: string | null } | null = null;
  const withImage = await base.select("id,image_path")
    .eq("id", id).eq("tenant_id", context.tenantId)
    .eq("is_public", false).is("published_at", null).maybeSingle();
  if (withImage.error && (withImage.error.code === "42703" || withImage.error.code === "PGRST204" || withImage.error.code === "PGRST_SCHEMA_CACHE")) {
    const legacy = await context.supabase.from("sports_public_announcements").select("id")
      .eq("id", id).eq("tenant_id", context.tenantId)
      .eq("is_public", false).is("published_at", null).maybeSingle();
    if (legacy.error) {
      return NextResponse.json({ error: "بررسی پیش‌نویس ناموفق بود. کد خطا: " + legacy.error.code }, { status: 500, headers: noStore });
    }
    draft = legacy.data;
  } else if (withImage.error) {
    return NextResponse.json({ error: "بررسی پیش‌نویس ناموفق بود. کد خطا: " + withImage.error.code }, { status: 500, headers: noStore });
  } else {
    draft = withImage.data;
  }
  if (!draft) return NextResponse.json({ error: "پیش‌نویس قابل حذف در این سازمان پیدا نشد." }, { status: 404, headers: noStore });

  const { data, error } = await context.supabase.from("sports_public_announcements").delete()
    .eq("id", id).eq("tenant_id", context.tenantId)
    .eq("is_public", false).is("published_at", null)
    .select("id").maybeSingle();
  if (error) {
    return NextResponse.json({ error: "حذف پیش‌نویس انجام نشد. کد خطا: " + error.code }, { status: 500, headers: noStore });
  }
  if (!data) return NextResponse.json({ error: "پیش‌نویس قابل حذف در این سازمان پیدا نشد." }, { status: 404, headers: noStore });

  let imageCleanupPending = false;
  if (draft.image_path && draft.image_path.startsWith(context.tenantId + "/" + id + "/")) {
    const { error: storageError } = await context.supabase.storage
      .from("sports-announcement-images").remove([draft.image_path]);
    imageCleanupPending = Boolean(storageError);
  }
  return NextResponse.json({ deleted: true, imageCleanupPending }, { headers: noStore });
}
