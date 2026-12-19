import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import {
  canCreateResult, canPublishResults, canReadResults, canUpdateResult,
} from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };
const isManager = (role: string) => role === "owner" || role === "admin";
type ResultAction = "approve" | "reject" | "publish" | "unpublish" | "void";
function changeReason(value: unknown) {
  return typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 500
    ? value.trim() : null;
}
function migrationPending() {
  return NextResponse.json({
    error: "مهاجرت گردش تأیید نتایج هنوز روی این محیط اجرا نشده است؛ هیچ تغییری اعمال نشد.",
    lifecycleMigrationPending: true,
  }, { status: 409, headers: NO_STORE });
}

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!canReadResults(context.role)) return NextResponse.json({ error: "اجازه مشاهده نتایج را ندارید." }, { status: 403, headers: NO_STORE });

  const { data, error, count } = await context.supabase.from("sports_results")
    .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at,status,change_reason,voided_at,void_reason,approval_status,reviewed_at,reviewed_by,review_reason", { count: "exact" })
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (!error) return NextResponse.json({ results: data ?? [], total: count ?? 0 }, { headers: NO_STORE });

  // Older preview environments remain readable, but cannot use review/publication actions.
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) {
    const legacyLifecycle = await context.supabase.from("sports_results")
      .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at,status,change_reason,voided_at,void_reason", { count: "exact" })
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (!legacyLifecycle.error) {
      return NextResponse.json({
        results: (legacyLifecycle.data ?? []).map((item) => ({
          ...item,
          status: item.status ?? "active",
          change_reason: item.change_reason ?? null,
          voided_at: item.voided_at ?? null,
          void_reason: item.void_reason ?? null,
          approval_status: item.is_public ? "approved" : "pending",
          reviewed_at: item.published_at ?? null,
          reviewed_by: null,
          review_reason: null,
        })),
        total: legacyLifecycle.count ?? (legacyLifecycle.data ?? []).length,
        lifecycleMigrationPending: true,
      }, { headers: NO_STORE });
    }
    const legacy = await context.supabase.from("sports_results")
      .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at", { count: "exact" })
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (!legacy.error) {
      return NextResponse.json({
        results: (legacy.data ?? []).map((item) => ({
          ...item,
          status: "active",
          change_reason: null,
          voided_at: null,
          void_reason: null,
          approval_status: item.is_public ? "approved" : "pending",
          reviewed_at: item.published_at ?? null,
          reviewed_by: null,
          review_reason: null,
        })),
        total: legacy.count ?? (legacy.data ?? []).length,
        lifecycleMigrationPending: true,
      }, { headers: NO_STORE });
    }
  }
  return NextResponse.json({ error: "دریافت نتایج ناموفق بود." }, { status: 500, headers: NO_STORE });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!canCreateResult(context.role)) return NextResponse.json({ error: "اجازه ثبت نتیجه ندارید." }, { status: 403, headers: NO_STORE });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات نتیجه معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const input = body as Record<string, unknown>;
  if ("team_id" in input) {
    return NextResponse.json({ error: "ثبت نتیجه تیمی هنوز فعال نشده است؛ فعلاً فقط نتیجه انفرادی ثبت می‌شود." }, { status: 409, headers: NO_STORE });
  }
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id) ||
      typeof input.event_id !== "string" || !UUID.test(input.event_id)) {
    return NextResponse.json({ error: "شناسه عضو و رویداد معتبر نیست." }, { status: 400, headers: NO_STORE });
  }

  const [{ data: member, error: memberError }, { data: event, error: eventError }] = await Promise.all([
    context.supabase.from("sports_members").select("id").eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle(),
    context.supabase.from("sports_events").select("id,event_date").eq("id", input.event_id).eq("tenant_id", context.tenantId).maybeSingle(),
  ]);
  if (memberError || eventError) return NextResponse.json({ error: "بررسی ارتباط عضو و مسابقه ناموفق بود." }, { status: 500, headers: NO_STORE });
  if (!member || !event) return NextResponse.json({ error: "عضو یا مسابقه در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (Date.parse(event.event_date) > Date.now()) {
    return NextResponse.json({ error: "ثبت نتیجه فقط برای مسابقه‌ای با تاریخ برگزاری گذشته مجاز است." }, { status: 409, headers: NO_STORE });
  }

  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) {
    return NextResponse.json({ error: "امتیاز یا رکورد باید عدد معتبر باشد." }, { status: 400, headers: NO_STORE });
  }
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) {
    return NextResponse.json({ error: "رتبه باید یک عدد صحیح بزرگ‌تر از صفر باشد." }, { status: 400, headers: NO_STORE });
  }
  if (notes !== null && notes.length > 2000) {
    return NextResponse.json({ error: "توضیحات نباید بیش از ۲۰۰۰ نویسه باشد." }, { status: 400, headers: NO_STORE });
  }

  let { data, error } = await context.supabase.from("sports_results").insert({
    tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id,
    score, rank, notes, is_public: false, published_at: null, published_by: null,
    change_reason: "ثبت اولیه نتیجه؛ پیش‌نویس برای بررسی",
  }).select("id,member_id,event_id,score,rank,notes,is_public,published_at,status,approval_status,reviewed_at,reviewed_by,review_reason").single();

  if (error && (error.code === "42703" || /column .* does not exist/i.test(error.message ?? ""))) {
    const legacy = await context.supabase.from("sports_results").insert({
      tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id,
      score, rank, notes, is_public: false, published_at: null,
    }).select("id,member_id,event_id,score,rank,notes,is_public,published_at").single();
    data = legacy.data ? { ...legacy.data, status: "active", approval_status: "pending", reviewed_at: null, reviewed_by: null, review_reason: null } : null;
    error = legacy.error;
  }
  if (error) return NextResponse.json({ error: "ثبت نتیجه ناموفق بود؛ ارتباط عضو و رویداد با سازمان را بررسی کنید." }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ result: data }, { status: 201, headers: NO_STORE });
}

export async function PATCH(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "درخواست معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id)) {
    return NextResponse.json({ error: "شناسه نتیجه معتبر نیست." }, { status: 400, headers: NO_STORE });
  }

  const actionValue = input.action;
  const actions: ResultAction[] = ["approve", "reject", "publish", "unpublish", "void"];
  const action = typeof actionValue === "string" && actions.includes(actionValue as ResultAction)
    ? actionValue as ResultAction : null;
  if (actionValue !== undefined && !action) {
    return NextResponse.json({ error: "عملیات گردش نتیجه معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if (action && (!canPublishResults(context.role) || !isManager(context.role))) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان اجازه بررسی و انتشار نتایج را دارد." }, { status: 403, headers: NO_STORE });
  }
  if (!action && (!canUpdateResult(context.role) || !isManager(context.role))) {
    return NextResponse.json({ error: "اجازه اصلاح نتیجه را ندارید." }, { status: 403, headers: NO_STORE });
  }

  const reason = changeReason(input.change_reason);
  if (!reason) {
    return NextResponse.json({ error: "برای هر تصمیم یا اصلاح نتیجه، دلیل معتبر حداقل ۵ نویسه‌ای الزامی است." }, { status: 400, headers: NO_STORE });
  }

  const { data: current, error: currentError } = await context.supabase.from("sports_results")
    .select("id,event_id,status,is_public,approval_status")
    .eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentError) {
    if (currentError.code === "42703" || /column .* does not exist/i.test(currentError.message ?? "")) return migrationPending();
    return NextResponse.json({ error: "بررسی نتیجه پیش از تغییر ناموفق بود." }, { status: 500, headers: NO_STORE });
  }
  if (!current) return NextResponse.json({ error: "نتیجه در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (current.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل تغییر نیست." }, { status: 409, headers: NO_STORE });

  if (action) {
    if (action === "approve" || action === "reject") {
      if (current.is_public) return NextResponse.json({ error: "نتیجه منتشرشده ابتدا باید از انتشار خارج شود." }, { status: 409, headers: NO_STORE });
      if (current.approval_status !== "pending") {
        return NextResponse.json({ error: "فقط نتیجه در انتظار بررسی قابل تأیید یا رد است." }, { status: 409, headers: NO_STORE });
      }
      const { data, error } = await context.supabase.from("sports_results").update({
        approval_status: action === "approve" ? "approved" : "rejected",
        reviewed_at: new Date().toISOString(),
        reviewed_by: context.user.id,
        review_reason: reason,
        change_reason: reason,
      }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
        .eq("is_public", false).eq("approval_status", "pending")
        .select("id,approval_status,reviewed_at,reviewed_by,review_reason,is_public,status").maybeSingle();
      if (error) return NextResponse.json({ error: "ثبت تصمیم بررسی نتیجه ناموفق بود." }, { status: 400, headers: NO_STORE });
      if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
      return NextResponse.json({ result: data }, { headers: NO_STORE });
    }

    if (action === "publish") {
      if (current.is_public) return NextResponse.json({ error: "این نتیجه قبلاً منتشر شده است." }, { status: 409, headers: NO_STORE });
      if (current.approval_status !== "approved") {
        return NextResponse.json({ error: "انتشار فقط پس از تأیید نتیجه مجاز است." }, { status: 409, headers: NO_STORE });
      }
      const { data, error } = await context.supabase.from("sports_results").update({
        is_public: true, published_at: new Date().toISOString(), published_by: context.user.id,
        change_reason: reason,
      }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
        .eq("is_public", false).eq("approval_status", "approved")
        .select("id,is_public,published_at,published_by,approval_status,status").maybeSingle();
      if (error) return NextResponse.json({ error: "انتشار نتیجه ناموفق بود." }, { status: 400, headers: NO_STORE });
      if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
      return NextResponse.json({ result: data }, { headers: NO_STORE });
    }

    if (action === "unpublish") {
      if (!current.is_public) return NextResponse.json({ error: "این نتیجه اکنون منتشرشده نیست." }, { status: 409, headers: NO_STORE });
      const { data, error } = await context.supabase.from("sports_results").update({
        is_public: false, published_at: null, published_by: null, change_reason: reason,
      }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
        .eq("is_public", true).eq("approval_status", "approved")
        .select("id,is_public,published_at,published_by,approval_status,status").maybeSingle();
      if (error) return NextResponse.json({ error: "لغو انتشار نتیجه ناموفق بود." }, { status: 400, headers: NO_STORE });
      if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
      return NextResponse.json({ result: data }, { headers: NO_STORE });
    }

    if (current.is_public) {
      return NextResponse.json({ error: "برای ابطال نتیجه منتشرشده، ابتدا لغو انتشار را ثبت کنید." }, { status: 409, headers: NO_STORE });
    }
    const { data, error } = await context.supabase.from("sports_results").update({
      status: "voided", voided_at: new Date().toISOString(), voided_by: context.user.id,
      void_reason: reason, change_reason: reason,
    }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
      .eq("is_public", false)
      .select("id,status,is_public,voided_at,voided_by,void_reason").maybeSingle();
    if (error) return NextResponse.json({ error: "ابطال نتیجه ناموفق بود." }, { status: 400, headers: NO_STORE });
    if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ result: data }, { headers: NO_STORE });
  }

  if ("member_id" in input && (typeof input.member_id !== "string" || !UUID.test(input.member_id))) {
    return NextResponse.json({ error: "شناسه عضو برای اصلاح معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if ("event_id" in input && (typeof input.event_id !== "string" || !UUID.test(input.event_id))) {
    return NextResponse.json({ error: "شناسه مسابقه برای اصلاح معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if (current.is_public) return NextResponse.json({ error: "نتیجه منتشرشده ابتدا باید از انتشار خارج شود." }, { status: 409, headers: NO_STORE });

  if (typeof input.member_id === "string") {
    const { data: member, error } = await context.supabase.from("sports_members").select("id")
      .eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !member) return NextResponse.json({ error: "عضو انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  }
  if (typeof input.event_id === "string") {
    const { data: event, error } = await context.supabase.from("sports_events").select("id,event_date")
      .eq("id", input.event_id).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !event) return NextResponse.json({ error: "مسابقه انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
    if (Date.parse(event.event_date) > Date.now()) return NextResponse.json({ error: "نتیجه فقط به مسابقه‌ای با تاریخ گذشته متصل می‌شود." }, { status: 409, headers: NO_STORE });
  }

  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) return NextResponse.json({ error: "امتیاز معتبر نیست." }, { status: 400, headers: NO_STORE });
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) return NextResponse.json({ error: "رتبه معتبر نیست." }, { status: 400, headers: NO_STORE });
  if (notes !== null && notes.length > 2000) return NextResponse.json({ error: "توضیحات بیش از حد طولانی است." }, { status: 400, headers: NO_STORE });

  const update: Record<string, unknown> = {
    score, rank, notes, change_reason: reason,
    approval_status: "pending", reviewed_at: null, reviewed_by: null, review_reason: null,
  };
  if (typeof input.member_id === "string") update.member_id = input.member_id;
  if (typeof input.event_id === "string") update.event_id = input.event_id;
  const { data, error } = await context.supabase.from("sports_results").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
    .eq("is_public", false).eq("approval_status", current.approval_status)
    .select("id,member_id,event_id,score,rank,notes,status,is_public,approval_status,reviewed_at,reviewed_by,review_reason").maybeSingle();
  if (error) return NextResponse.json({ error: "اصلاح نتیجه انجام نشد؛ دلیل تغییر و ارتباط عضو و رویداد را بررسی کنید." }, { status: 400, headers: NO_STORE });
  if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ result: data }, { headers: NO_STORE });
}
