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
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const context = result.context;
  const { data, error } = await context.supabase.from("sports_public_announcements")
    .select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت اطلاعیه‌ها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ announcements: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (result.response) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  const content = typeof input.body === "string" ? input.body.trim() : "";
  const category = typeof input.category === "string" ? input.category : "general";
  const startsAt = input.starts_at == null || input.starts_at === "" ? null : String(input.starts_at);
  const expiresAt = input.expires_at == null || input.expires_at === "" ? null : String(input.expires_at);
  if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 ||
      content.length < 3 || content.length > 12000 || !categories.has(category) ||
      (startsAt !== null && Number.isNaN(Date.parse(startsAt))) ||
      (expiresAt !== null && Number.isNaN(Date.parse(expiresAt))) ||
      (startsAt !== null && expiresAt !== null && Date.parse(expiresAt) <= Date.parse(startsAt))) {
    return NextResponse.json({ error: "عنوان، خلاصه، متن، دسته یا بازه زمانی معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_public_announcements").insert({
    tenant_id: context.tenantId, title, summary, body: content, category,
    starts_at: startsAt ? new Date(startsAt).toISOString() : null,
    expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
    created_by: context.user.id,
  }).select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت اطلاعیه انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ announcement: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (result.response) return result.response;
  const { context } = result;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !uuid.test(input.id)) {
    return NextResponse.json({ error: "شناسه محتوا معتبر نیست." }, { status: 400, headers: noStore });
  }

  if (input.action === "update") {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const summary = typeof input.summary === "string" ? input.summary.trim() : "";
    const content = typeof input.body === "string" ? input.body.trim() : "";
    const category = typeof input.category === "string" ? input.category : "general";
    const startsAt = input.starts_at == null || input.starts_at === "" ? null : String(input.starts_at);
    const expiresAt = input.expires_at == null || input.expires_at === "" ? null : String(input.expires_at);
    if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 ||
        content.length < 3 || content.length > 12000 || !categories.has(category) ||
        (startsAt !== null && Number.isNaN(Date.parse(startsAt))) ||
        (expiresAt !== null && Number.isNaN(Date.parse(expiresAt))) ||
        (startsAt !== null && expiresAt !== null && Date.parse(expiresAt) <= Date.parse(startsAt))) {
      return NextResponse.json({ error: "اطلاعات و بازه زمانی محتوا معتبر نیست." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.from("sports_public_announcements")
      .update({
        title, summary, body: content, category,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id).eq("tenant_id", context.tenantId)
      .select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "اصلاح محتوا انجام نشد." }, { status: 400, headers: noStore });
    if (!data) return NextResponse.json({ error: "محتوا در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
    return NextResponse.json({ announcement: data }, { headers: noStore });
  }

  if (typeof input.publish !== "boolean") {
    return NextResponse.json({ error: "وضعیت انتشار معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.rpc("set_sports_announcement_publication", {
    p_tenant_id: context.tenantId,
    p_announcement_id: input.id,
    p_publish: input.publish,
  });
  if (error) {
    const code = error.code;
    if (code === "42501") {
      return NextResponse.json({ error: "مجوز انتشار برای این سازمان تأیید نشد؛ نقش مالک یا مدیر سازمان را بررسی کنید." }, { status: 403, headers: noStore });
    }
    if (code === "28000" || code === "PGRST301") {
      return NextResponse.json({ error: "نشست کاربری معتبر نیست؛ دوباره وارد حساب شوید." }, { status: 401, headers: noStore });
    }
    if (code === "PGRST202" || code === "42883") {
      return NextResponse.json({ error: "سرویس انتشار در پایگاه داده نصب یا همگام‌سازی نشده است." }, { status: 503, headers: noStore });
    }
    return NextResponse.json({ error: "عملیات انتشار در پایگاه داده انجام نشد. کد خطا: " + (code || "UNKNOWN") }, { status: 500, headers: noStore });
  }
  const publication = Array.isArray(data) ? data[0] : data;
  if (!publication) return NextResponse.json({ error: "اطلاعیه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ publication }, { headers: noStore });
}

export async function DELETE(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !uuid.test(id)) {
    return NextResponse.json({ error: "شناسه محتوا معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await result.context.supabase.from("sports_public_announcements")
    .delete()
    .eq("id", id)
    .eq("tenant_id", result.context.tenantId)
    .eq("is_public", false)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "حذف پیش‌نویس انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "فقط پیش‌نویس خصوصی قابل حذف است؛ ابتدا انتشار را لغو کنید." }, { status: 409, headers: noStore });
  return NextResponse.json({ deleted: true }, { headers: noStore });
}
