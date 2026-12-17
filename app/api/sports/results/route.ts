import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import {
  canCreateResult, canReadResults, canUpdateResult, canPublishResults,
} from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };
const isManager = (role: string) => role === "owner" || role === "admin";
function changeReason(value: unknown) {
  return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500
    ? value.trim() : null;
}

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadResults(context.role)) return NextResponse.json({ error: "اجازه مشاهده نتایج را ندارید." }, { status: 403 });

  const { data, error, count } = await context.supabase.from("sports_results")
    .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at,status,change_reason,voided_at,void_reason", { count: "exact" })
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (!error) return NextResponse.json({ results: data ?? [], total: count ?? 0 }, { headers: NO_STORE });
  // Preview deployments may still point at the pre-migration database. Keep existing
  // records readable without pretending lifecycle operations are available.
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) {
    const legacy = await context.supabase.from("sports_results")
      .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (!legacy.error) {
      return NextResponse.json({
        results: (legacy.data ?? []).map((item) => ({ ...item, status: "active", change_reason: null, voided_at: null, void_reason: null })),
        total: legacy.count ?? (legacy.data ?? []).length,
        lifecycleMigrationPending: true,
      }, { headers: NO_STORE });
    }
  }
  return NextResponse.json({ error: "دریافت نتایج ناموفق بود." }, { status: 500 });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateResult(context.role)) return NextResponse.json({ error: "اجازه ثبت نتیجه ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات نتیجه معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  if ("team_id" in input) {
    return NextResponse.json({ error: "ثبت نتیجه تیمی هنوز فعال نشده است؛ فعلاً فقط نتیجه انفرادی ثبت می‌شود." }, { status: 409 });
  }
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id) ||
      typeof input.event_id !== "string" || !UUID.test(input.event_id)) {
    return NextResponse.json({ error: "شناسه عضو و رویداد معتبر نیست." }, { status: 400 });
  }

  const [{ data: member, error: memberError }, { data: event, error: eventError }] = await Promise.all([
    context.supabase.from("sports_members").select("id").eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle(),
    context.supabase.from("sports_events").select("id,event_date").eq("id", input.event_id).eq("tenant_id", context.tenantId).maybeSingle(),
  ]);
  if (memberError || eventError) return NextResponse.json({ error: "بررسی ارتباط عضو و مسابقه ناموفق بود." }, { status: 500 });
  if (!member || !event) return NextResponse.json({ error: "عضو یا مسابقه در سازمان فعال پیدا نشد." }, { status: 404 });
  if (Date.parse(event.event_date) > Date.now()) {
    return NextResponse.json({ error: "ثبت نتیجه فقط برای مسابقه‌ای با تاریخ برگزاری گذشته مجاز است." }, { status: 409 });
  }
  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) {
    return NextResponse.json({ error: "امتیاز یا رکورد باید عدد معتبر باشد." }, { status: 400 });
  }
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) {
    return NextResponse.json({ error: "رتبه باید یک عدد صحیح بزرگ‌تر از صفر باشد." }, { status: 400 });
  }
  if (notes !== null && notes.length > 2000) {
    return NextResponse.json({ error: "توضیحات نباید بیش از ۲۰۰۰ نویسه باشد." }, { status: 400 });
  }
  let { data, error } = await context.supabase.from("sports_results").insert({
    tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id,
    score, rank, notes, is_public: false, published_at: null, published_by: null,
    change_reason: "ثبت اولیه نتیجه؛ پیش‌نویس داخلی",
  }).select("id,member_id,event_id,score,rank,notes,is_public,published_at,status").single();
  if (error && (error.code === "42703" || /column .* does not exist/i.test(error.message ?? ""))) {
    const legacy = await context.supabase.from("sports_results").insert({
      tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id,
      score, rank, notes, is_public: false, published_at: null,
    }).select("id,member_id,event_id,score,rank,notes,is_public,published_at").single();
    data = legacy.data ? { ...legacy.data, status: "active" } : null;
    error = legacy.error;
  }
  if (error) return NextResponse.json({ error: "ثبت نتیجه ناموفق بود؛ ارتباط عضو و رویداد با سازمان را بررسی کنید." }, { status: 400 });
  return NextResponse.json({ result: data }, { status: 201, headers: NO_STORE });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "درخواست معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id)) {
    return NextResponse.json({ error: "شناسه نتیجه معتبر نیست." }, { status: 400 });
  }

  const action = input.action;
  if (action === "publish" || action === "unpublish" || action === "void") {
    return NextResponse.json({
      error: "گردش انتشار و ابطال در مرحله ثبت نتایج تاریخی غیرفعال است؛ سوابق فعلی بدون تغییر حفظ می‌شوند.",
    }, { status: 409 });
  }
  if (action === "publish" || action === "unpublish" || action === "void") {
    if (!canPublishResults(context.role)) {
      return NextResponse.json({ error: "فقط مدیر سازمان مجاز به انتشار یا ابطال نتیجه است." }, { status: 403 });
    }
    const reason = changeReason(input.change_reason);
    if (!reason) return NextResponse.json({ error: "ثبت دلیل تغییر (حداقل ۵ نویسه) الزامی است." }, { status: 400 });

    const { data: current, error: readError } = await context.supabase.from("sports_results")
      .select("id,event_id,status,is_public").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
    if (readError) return NextResponse.json({ error: "برای فعال‌سازی گردش انتشار، Migration جدید باید روی پایگاه داده محیط آزمایشی اعمال شود." }, { status: 503 });
    if (!current) return NextResponse.json({ error: "نتیجه در سازمان فعال پیدا نشد." }, { status: 404 });
    if (current.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل انتشار یا تغییر نیست." }, { status: 409 });

    if (action === "publish") {
      const { data: event, error: eventError } = await context.supabase.from("sports_events")
        .select("status,is_public").eq("id", current.event_id).eq("tenant_id", context.tenantId).maybeSingle();
      if (eventError || !event) return NextResponse.json({ error: "رویداد مرتبط پیدا نشد." }, { status: 409 });
      if (event.status !== "completed" || event.is_public !== true) {
        return NextResponse.json({ error: "انتشار نتیجه فقط برای رویداد تکمیل‌شده و عمومی مجاز است." }, { status: 409 });
      }
    }
    const update = action === "void"
      ? { status: "voided", voided_at: new Date().toISOString(), voided_by: context.user.id,
          void_reason: reason, change_reason: reason, is_public: false, published_at: null, published_by: null }
      : { is_public: action === "publish", published_at: action === "publish" ? new Date().toISOString() : null,
          published_by: action === "publish" ? context.user.id : null, change_reason: reason };
    const { data, error } = await context.supabase.from("sports_results").update(update)
      .eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
      .select("id,status,is_public,published_at,voided_at,void_reason").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "تغییر وضعیت نتیجه انجام نشد." }, { status: 409 });
    return NextResponse.json({ result: data }, { headers: NO_STORE });
  }

  if (!canUpdateResult(context.role) || !isManager(context.role)) {
    return NextResponse.json({ error: "اجازه اصلاح نتیجه را ندارید." }, { status: 403 });
  }
  const reason = changeReason(input.change_reason);
  if (!reason) return NextResponse.json({ error: "برای اصلاح نتیجه، دلیل تغییر الزامی است." }, { status: 400 });
  if ("member_id" in input && (typeof input.member_id !== "string" || !UUID.test(input.member_id))) {
    return NextResponse.json({ error: "شناسه عضو برای اصلاح معتبر نیست." }, { status: 400 });
  }
  if ("event_id" in input && (typeof input.event_id !== "string" || !UUID.test(input.event_id))) {
    return NextResponse.json({ error: "شناسه مسابقه برای اصلاح معتبر نیست." }, { status: 400 });
  }
  const { data: current, error: currentError } = await context.supabase.from("sports_results")
    .select("id,event_id,status,is_public").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentError) return NextResponse.json({ error: "بررسی نتیجه پیش از اصلاح ناموفق بود." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "نتیجه در سازمان فعال پیدا نشد." }, { status: 404 });
  if (current.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل اصلاح نیست." }, { status: 409 });
  if (current.is_public) return NextResponse.json({ error: "نتیجه منتشرشده فقط پس از بازبینی و لغو انتشار قابل اصلاح است؛ این گردش فعلاً غیرفعال است." }, { status: 409 });

  if (typeof input.member_id === "string") {
    const { data: member, error } = await context.supabase.from("sports_members").select("id")
      .eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !member) return NextResponse.json({ error: "عضو انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404 });
  }
  if (typeof input.event_id === "string") {
    const { data: event, error } = await context.supabase.from("sports_events").select("id,event_date")
      .eq("id", input.event_id).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !event) return NextResponse.json({ error: "مسابقه انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404 });
    if (Date.parse(event.event_date) > Date.now()) return NextResponse.json({ error: "نتیجه فقط به مسابقه‌ای با تاریخ گذشته متصل می‌شود." }, { status: 409 });
  }
  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) return NextResponse.json({ error: "امتیاز معتبر نیست." }, { status: 400 });
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) return NextResponse.json({ error: "رتبه معتبر نیست." }, { status: 400 });
  if (notes !== null && notes.length > 2000) return NextResponse.json({ error: "توضیحات بیش از حد طولانی است." }, { status: 400 });
  const update: Record<string, unknown> = { score, rank, notes, change_reason: reason };
  if (typeof input.member_id === "string") update.member_id = input.member_id;
  if (typeof input.event_id === "string") update.event_id = input.event_id;
  const { data, error } = await context.supabase.from("sports_results").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
    .select("id,member_id,event_id,score,rank,notes,status,is_public").maybeSingle();
  if (error) return NextResponse.json({ error: "اصلاح نتیجه انجام نشد؛ دلیل تغییر و ارتباط عضو و رویداد را بررسی کنید." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "نتیجه فعال در سازمان پیدا نشد." }, { status: 404 });
  return NextResponse.json({ result: data }, { headers: NO_STORE });
}
