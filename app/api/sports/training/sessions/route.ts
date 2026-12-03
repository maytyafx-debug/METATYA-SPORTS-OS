import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin", "staff"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!managers.has(context.role)) return fail("دسترسی مشاهده برنامه تمرین برای نقش شما مجاز نیست.", 403);

  const { data, error } = await context.supabase.from("sports_training_sessions")
    .select("id,title,sport_catalogue_id,coach_member_id,starts_at,ends_at,location,capacity,status,notes,created_at,updated_at")
    .eq("tenant_id", context.tenantId).order("starts_at", { ascending: false }).limit(300);
  if (error) return fail("دریافت برنامه تمرین‌ها ناموفق بود.", 500);

  const coachIds = [...new Set((data ?? []).map((item) => item.coach_member_id).filter((id): id is string => Boolean(id)))];
  const { data: coaches, error: coachError } = coachIds.length
    ? await context.supabase.from("sports_members").select("id,full_name").eq("tenant_id", context.tenantId).in("id", coachIds)
    : { data: [], error: null };
  if (coachError) return fail("دریافت فهرست مربیان ناموفق بود.", 500);
  const coachById = new Map((coaches ?? []).map((item) => [item.id, item.full_name]));
  return NextResponse.json({
    sessions: (data ?? []).map((item) => ({ ...item, coach_name: item.coach_member_id ? coachById.get(item.coach_member_id) ?? null : null })),
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!managers.has(context.role)) return fail("فقط مدیر یا مسئول مجاز می‌تواند جلسه تمرین تعریف کند.", 403);

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 8192) return fail("حجم درخواست بیش از حد مجاز است.", 413);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("ساختار جلسه تمرین معتبر نیست.");
  const input = body as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const startsAt = typeof input.starts_at === "string" ? Date.parse(input.starts_at) : NaN;
  const endsAt = typeof input.ends_at === "string" ? Date.parse(input.ends_at) : NaN;
  const location = typeof input.location === "string" && input.location.trim() ? input.location.trim() : null;
  const notes = typeof input.notes === "string" && input.notes.trim() ? input.notes.trim() : null;
  const capacity = input.capacity == null || input.capacity === "" ? null : Number(input.capacity);
  const coachMemberId = input.coach_member_id == null || input.coach_member_id === "" ? null : input.coach_member_id;

  if (title.length < 2 || title.length > 180 || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) ||
      endsAt <= startsAt || (location !== null && location.length > 180) ||
      (notes !== null && notes.length > 2000) ||
      (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 10000)) ||
      (coachMemberId !== null && (typeof coachMemberId !== "string" || !UUID.test(coachMemberId)))) {
    return fail("عنوان، زمان، ظرفیت یا اطلاعات جلسه معتبر نیست.");
  }

  if (coachMemberId) {
    const { data: coach, error } = await context.supabase.from("sports_coach_profiles")
      .select("member_id").eq("tenant_id", context.tenantId).eq("member_id", coachMemberId)
      .eq("professional_status", "active").maybeSingle();
    if (error || !coach) return fail("مربی انتخاب‌شده در این سازمان پرونده فعال ندارد.");
  }

  const catalogue = await resolveSportCatalogueSelection(context.supabase, input.sport_catalogue_id, null);
  if (!catalogue.ok) return fail(catalogue.error);

  const { data, error } = await context.supabase.from("sports_training_sessions").insert({
    tenant_id: context.tenantId, title, sport_catalogue_id: catalogue.id,
    coach_member_id: coachMemberId, starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(endsAt).toISOString(), location, capacity, notes,
    created_by: context.user.id, status: "planned",
  }).select("id,title,sport_catalogue_id,coach_member_id,starts_at,ends_at,location,capacity,status,notes,created_at").single();
  if (error) return fail("ثبت جلسه تمرین انجام نشد؛ اطلاعات مربی و رشته را بررسی کنید.");
  return NextResponse.json({ session: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return fail(context.error, context.status);
  if (!managers.has(context.role)) return fail("فقط مدیر یا مسئول مجاز می‌تواند وضعیت جلسه را تغییر دهد.", 403);

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("ساختار تغییر وضعیت معتبر نیست.");
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id) ||
      !["completed", "cancelled"].includes(String(input.status))) {
    return fail("شناسه یا وضعیت نهایی جلسه معتبر نیست.");
  }
  const { data, error } = await context.supabase.from("sports_training_sessions")
    .update({ status: input.status }).eq("id", input.id).eq("tenant_id", context.tenantId)
    .eq("status", "planned")
    .select("id,status,updated_at").maybeSingle();
  if (error) return fail("تغییر وضعیت جلسه انجام نشد.");
  if (!data) return fail("جلسه در وضعیت قابل تغییر پیدا نشد یا قبلاً نهایی شده است.", 409);
  return NextResponse.json({ session: data }, { headers: noStore });
}
