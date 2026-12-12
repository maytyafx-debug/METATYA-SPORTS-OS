import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canCreateResult, canReadResults, canUpdateResult, canVoidResult, canPublishResults } from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESULT_FIELDS = "id,member_id,event_id,score,rank,notes,created_at,is_public,published_at,status";
function recordBody(value: unknown): value is Record<string, unknown> { return Boolean(value && typeof value === "object" && !Array.isArray(value)); }
function validReason(value: unknown): value is string { return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500; }
function parseScore(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.abs(parsed) <= 999999999 ? parsed : undefined;
}
function parseRank(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadResults(context.role)) return NextResponse.json({ error: "اجازه مشاهده نتایج را ندارید." }, { status: 403 });
  const { data, error } = await context.supabase.from("sports_results").select(RESULT_FIELDS)
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "دریافت نتایج ناموفق بود." }, { status: 500 });
  return NextResponse.json({ results: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateResult(context.role)) return NextResponse.json({ error: "اجازه ثبت نتیجه ندارید." }, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body) || typeof body.member_id !== "string" || !UUID.test(body.member_id) ||
      typeof body.event_id !== "string" || !UUID.test(body.event_id)) {
    return NextResponse.json({ error: "شناسه عضو و رویداد معتبر نیست." }, { status: 400 });
  }
  const score = parseScore(body.score);
  const rank = parseRank(body.rank);
  const notes = typeof body.notes === "string" ? body.notes.trim() : body.notes == null ? null : undefined;
  if (score === undefined) return NextResponse.json({ error: "امتیاز یا رکورد باید عدد معتبر باشد." }, { status: 400 });
  if (rank === undefined) return NextResponse.json({ error: "رتبه باید عدد صحیح بزرگ‌تر از صفر باشد." }, { status: 400 });
  if (notes === undefined || (notes !== null && notes.length > 2000)) return NextResponse.json({ error: "توضیحات معتبر نیست." }, { status: 400 });

  const { data, error } = await context.supabase.from("sports_results").insert({
    tenant_id: context.tenantId, member_id: body.member_id, event_id: body.event_id, score, rank, notes,
  }).select(RESULT_FIELDS).single();
  if (error) return NextResponse.json({ error: "ثبت نتیجه ناموفق بود؛ ارتباط عضو و رویداد با سازمان را بررسی کنید." }, { status: 400 });
  return NextResponse.json({ result: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canUpdateResult(context.role)) return NextResponse.json({ error: "اجازه اصلاح نتیجه را ندارید." }, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  if (!recordBody(body) || typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "شناسه نتیجه معتبر نیست." }, { status: 400 });
  }
  if (!validReason(body.change_reason)) return NextResponse.json({ error: "برای ثبت تاریخچه، دلیل تغییر (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
  if (body.status !== undefined && body.status !== "voided") return NextResponse.json({ error: "نتیجهٔ باطل‌شده قابل بازگردانی نیست؛ برای اصلاح، نتیجهٔ تازه ثبت کنید." }, { status: 400 });
  if (body.status === "voided" && !canVoidResult(context.role)) return NextResponse.json({ error: "ابطال نتیجه فقط با دسترسی مالک سازمان انجام می‌شود." }, { status: 403 });

  const { data: existing, error: lookupError } = await context.supabase.from("sports_results")
    .select("id,status,is_public").eq("id", body.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (lookupError) return NextResponse.json({ error: "بررسی نتیجه ممکن نشد." }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "نتیجه پیدا نشد." }, { status: 404 });
  if (existing.status === "voided") return NextResponse.json({ error: "این نتیجه قبلاً باطل شده است؛ سابقه آن حفظ می‌شود." }, { status: 409 });

  if (body.action === "publish" || body.action === "unpublish") {
    if (!canPublishResults(context.role)) return NextResponse.json({ error: "انتشار عمومی نتیجه فقط برای مالک یا مدیر سازمان مجاز است." }, { status: 403 });
    if (!validReason(body.change_reason)) return NextResponse.json({ error: "دلیل انتشار یا لغو انتشار (حداقل ۵ نویسه) الزامی است." }, { status: 400 });
    const { data: existing, error: lookupError } = await context.supabase.from("sports_results")
      .select("id,event_id,status").eq("id", body.id).eq("tenant_id", context.tenantId).maybeSingle();
    if (lookupError) return NextResponse.json({ error: "بررسی نتیجه ممکن نشد." }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "نتیجه پیدا نشد." }, { status: 404 });
    if (body.action === "publish") {
      if (existing.status === "voided") return NextResponse.json({ error: "نتیجه باطل‌شده قابل انتشار نیست." }, { status: 409 });
      const { data: parentEvent, error: eventError } = await context.supabase.from("sports_events")
        .select("status,is_public").eq("id", existing.event_id).eq("tenant_id", context.tenantId).maybeSingle();
      if (eventError) return NextResponse.json({ error: "بررسی وضعیت مسابقه ممکن نشد." }, { status: 500 });
      if (!parentEvent || parentEvent.status !== "completed" || !parentEvent.is_public) {
        return NextResponse.json({ error: "ابتدا مسابقه باید پایان‌یافته و منتشرشده باشد؛ سپس نتیجه قابل انتشار است." }, { status: 409 });
      }
    }
    const publishing = body.action === "publish";
    const { data, error } = await context.supabase.from("sports_results").update({
      is_public: publishing, published_at: publishing ? new Date().toISOString() : null,
      published_by: publishing ? context.user.id : null, change_reason: body.change_reason.trim(),
    }).eq("id", body.id).eq("tenant_id", context.tenantId).select(RESULT_FIELDS).maybeSingle();
    if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار نتیجه ناموفق بود؛ migration انتشار باید در محیط اعمال شده باشد." }, { status: 400 });
    if (!data) return NextResponse.json({ error: "نتیجه پیدا نشد." }, { status: 404 });
    return NextResponse.json({ result: data }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const updates: Record<string, unknown> = { change_reason: body.change_reason.trim() };
  if (body.member_id !== undefined) {
    if (typeof body.member_id !== "string" || !UUID.test(body.member_id)) return NextResponse.json({ error: "شناسه عضو معتبر نیست." }, { status: 400 });
    updates.member_id = body.member_id;
  }
  if (body.event_id !== undefined) {
    if (typeof body.event_id !== "string" || !UUID.test(body.event_id)) return NextResponse.json({ error: "شناسه رویداد معتبر نیست." }, { status: 400 });
    updates.event_id = body.event_id;
  }
  if (body.score !== undefined) {
    const score = parseScore(body.score);
    if (score === undefined) return NextResponse.json({ error: "امتیاز یا رکورد باید عدد معتبر باشد." }, { status: 400 });
    updates.score = score;
  }
  if (body.rank !== undefined) {
    const rank = parseRank(body.rank);
    if (rank === undefined) return NextResponse.json({ error: "رتبه باید عدد صحیح بزرگ‌تر از صفر باشد." }, { status: 400 });
    updates.rank = rank;
  }
  if (body.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== "string") return NextResponse.json({ error: "توضیحات معتبر نیست." }, { status: 400 });
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;
    if (notes !== null && notes.length > 2000) return NextResponse.json({ error: "توضیحات نباید بیش از ۲۰۰۰ نویسه باشد." }, { status: 400 });
    updates.notes = notes;
  }
  if (body.status === "voided") {
    updates.status = "voided";
    updates.is_public = false;
  }
  if (Object.keys(updates).length === 1) return NextResponse.json({ error: "موردی برای تغییر انتخاب نشده است." }, { status: 400 });

  const { data, error } = await context.supabase.from("sports_results").update(updates)
    .eq("id", body.id).eq("tenant_id", context.tenantId).select(RESULT_FIELDS).maybeSingle();
  if (error) return NextResponse.json({ error: "اصلاح نتیجه ناموفق بود؛ مجوز پایگاه‌داده و migrationهای محیط را بررسی کنید." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "نتیجه پیدا نشد." }, { status: 404 });
  return NextResponse.json({ result: data }, { headers: { "Cache-Control": "private, no-store" } });
}
