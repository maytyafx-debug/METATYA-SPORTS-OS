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
function medalForRank(rank: number | null) {
  return rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : null;
}
function isMissingResultColumn(error: { code?: string; message?: string } | null | undefined) {
  const code = error?.code?.toUpperCase();
  const message = error?.message ?? "";
  return code === "42703" || code === "PGRST204" ||
    /column .* does not exist|could not find the .* column .* schema cache/i.test(message);
}
function migrationPending() {
  return NextResponse.json({
    error: "ساختار پایگاه داده نتایج کامل نیست؛ مهاجرت ستون‌های رده/تصویر و گردش تأیید باید در محیط مجاز اعمال شود. هیچ تغییری ثبت نشد.",
    resultSchemaMigrationPending: true,
  }, { status: 409, headers: NO_STORE });
}

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!canReadResults(context.role)) return NextResponse.json({ error: "اجازه مشاهده نتایج را ندارید." }, { status: 403, headers: NO_STORE });

  const { data, error, count } = await context.supabase.from("sports_results")
    .select("id,member_id,team_id,event_id,score,rank,category_label,notes,result_image_path,created_at,is_public,published_at,status,change_reason,voided_at,void_reason,approval_status,reviewed_at,reviewed_by,review_reason", { count: "exact" })
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (!error) {
    const rows = data ?? [];
    const imagePaths = [...new Set(rows.map((row) => row.result_image_path).filter((path): path is string => typeof path === "string" && path.length > 0))];
    const imageUrls = new Map<string, string>();
    if (imagePaths.length) {
      const signedImages = await Promise.all(imagePaths.map(async (path) => {
        const { data: signed } = await context.supabase.storage.from("sports-result-images").createSignedUrl(path, 300);
        return [path, signed?.signedUrl ?? ""] as const;
      }));
      for (const [path, url] of signedImages) if (url) imageUrls.set(path, url);
    }
    const teamIds = [...new Set(rows.map((row) => row.team_id).filter((id): id is string => typeof id === "string"))];
    const { data: teams, error: teamsError } = teamIds.length
      ? await context.supabase.from("sports_teams").select("id,name").eq("tenant_id", context.tenantId).in("id", teamIds)
      : { data: [], error: null };
    if (teamsError) return NextResponse.json({ error: "دریافت نام تیم‌های نتایج ناموفق بود." }, { status: 500, headers: NO_STORE });
    const teamNames = new Map((teams ?? []).map((team) => [team.id, team.name]));
    return NextResponse.json({
      results: rows.map((item) => ({
        ...item,
        result_image_url: item.result_image_path ? imageUrls.get(item.result_image_path) ?? null : null,
        result_image_path: undefined,
        team_name: item.team_id ? teamNames.get(item.team_id) ?? null : null,
        medal_type: medalForRank(item.rank == null ? null : Number(item.rank)),
      })),
      total: count ?? rows.length,
    }, { headers: NO_STORE });
  }

  // Some deployed databases have the review lifecycle columns but not the optional
  // result image/category columns. Retry with the lifecycle contract before treating
  // the workflow as unavailable.
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) {
    const compatible = await context.supabase.from("sports_results")
      .select("id,member_id,team_id,event_id,score,rank,notes,created_at,is_public,published_at,status,change_reason,voided_at,void_reason,approval_status,reviewed_at,reviewed_by,review_reason", { count: "exact" })
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (!compatible.error) {
      const rows = compatible.data ?? [];
      const teamIds = [...new Set(rows.map((row) => row.team_id).filter((id): id is string => typeof id === "string"))];
      const { data: teams, error: teamsError } = teamIds.length
        ? await context.supabase.from("sports_teams").select("id,name").eq("tenant_id", context.tenantId).in("id", teamIds)
        : { data: [], error: null };
      if (teamsError) return NextResponse.json({ error: "دریافت نام تیم‌های نتایج ناموفق بود." }, { status: 500, headers: NO_STORE });
      const teamNames = new Map((teams ?? []).map((team) => [team.id, team.name]));
      return NextResponse.json({
        results: rows.map((item) => ({
          ...item,
          category_label: null,
          result_image_url: null,
          team_name: item.team_id ? teamNames.get(item.team_id) ?? null : null,
          medal_type: medalForRank(item.rank == null ? null : Number(item.rank)),
        })),
        total: compatible.count ?? rows.length,
      }, { headers: NO_STORE });
    }
  }

  // Older preview environments without review lifecycle columns remain readable,
  // but cannot use review/publication actions.
  if (error.code === "42703" || /column .* does not exist/i.test(error.message ?? "")) {
    const legacyLifecycle = await context.supabase.from("sports_results")
      .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at,status,change_reason,voided_at,void_reason", { count: "exact" })
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
    if (!legacyLifecycle.error) {
      return NextResponse.json({
        results: (legacyLifecycle.data ?? []).map((item) => ({
          ...item,
          team_id: null,
          team_name: null,
          medal_type: medalForRank(item.rank == null ? null : Number(item.rank)),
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
          team_id: null,
          team_name: null,
          medal_type: medalForRank(item.rank == null ? null : Number(item.rank)),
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
  const isTeamResult = typeof input.team_id === "string" && UUID.test(input.team_id);
  if (isTeamResult && !isManager(context.role)) {
    return NextResponse.json({ error: "ثبت نتیجه تیمی فقط برای مدیر یا مالک سازمان مجاز است." }, { status: 403, headers: NO_STORE });
  }
  if ((input.team_id !== undefined && input.team_id !== null && !isTeamResult) ||
      (isTeamResult && input.member_id !== undefined && input.member_id !== null) ||
      (!isTeamResult && (typeof input.member_id !== "string" || !UUID.test(input.member_id))) ||
      typeof input.event_id !== "string" || !UUID.test(input.event_id)) {
    return NextResponse.json({ error: "برای نتیجه، دقیقاً یک ورزشکار یا یک تیم معتبر و یک مسابقه لازم است." }, { status: 400, headers: NO_STORE });
  }

  const [{ data: member, error: memberError }, { data: team, error: teamError }, { data: event, error: eventError }] = await Promise.all([
    isTeamResult
      ? Promise.resolve({ data: null, error: null })
      : context.supabase.from("sports_members").select("id").eq("id", input.member_id as string).eq("tenant_id", context.tenantId).maybeSingle(),
    isTeamResult
      ? context.supabase.from("sports_teams").select("id,sport_catalogue_id,status").eq("id", input.team_id as string).eq("tenant_id", context.tenantId).eq("status", "active").maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    context.supabase.from("sports_events").select("id,event_date,sport_catalogue_id").eq("id", input.event_id as string).eq("tenant_id", context.tenantId).maybeSingle(),
  ]);
  if (memberError || teamError || eventError) return NextResponse.json({ error: "بررسی ارتباط ورزشکار/تیم و مسابقه ناموفق بود." }, { status: 500, headers: NO_STORE });
  if ((!isTeamResult && !member) || (isTeamResult && !team) || !event) {
    return NextResponse.json({ error: "ورزشکار، تیم یا مسابقه در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  }
  if (isTeamResult && team!.sport_catalogue_id !== event!.sport_catalogue_id) {
    return NextResponse.json({ error: "رشته تیم و مسابقه باید یکسان باشد." }, { status: 409, headers: NO_STORE });
  }
  if (Date.parse(event.event_date) > Date.now()) {
    return NextResponse.json({ error: "ثبت نتیجه فقط برای مسابقه‌ای با تاریخ برگزاری گذشته مجاز است." }, { status: 409, headers: NO_STORE });
  }

  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  const categoryLabel = input.category_label == null || input.category_label === "" ? null : String(input.category_label).trim();
  if (categoryLabel !== null && categoryLabel.length > 120) return NextResponse.json({ error: "عنوان رده یا ماده نباید بیش از ۱۲۰ نویسه باشد." }, { status: 400, headers: NO_STORE });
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
    tenant_id: context.tenantId,
    member_id: isTeamResult ? null : input.member_id,
    team_id: isTeamResult ? input.team_id : null,
    event_id: input.event_id,
    score, rank, category_label: categoryLabel, notes, is_public: false, published_at: null, published_by: null,
    change_reason: "ثبت اولیه نتیجه؛ پیش‌نویس برای بررسی",
  }).select("id,member_id,team_id,event_id,score,rank,category_label,notes,is_public,published_at,status,approval_status,reviewed_at,reviewed_by,review_reason").single();

  if (error && !isTeamResult && isMissingResultColumn(error)) {
    if (categoryLabel !== null) return migrationPending();
    const legacy = await context.supabase.from("sports_results").insert({
      tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id,
      score, rank, notes, is_public: false, published_at: null,
    }).select("id,member_id,event_id,score,rank,notes,is_public,published_at").single();
    data = legacy.data ? { ...legacy.data, team_id: null, category_label: null, status: "active", approval_status: "pending", reviewed_at: null, reviewed_by: null, review_reason: null } : null;
    error = legacy.error;
  }
  if (error) {
    if (isMissingResultColumn(error)) return migrationPending();
    if (error.code === "42501") return NextResponse.json({ error: "مجوزهای ثبت نتیجه در پایگاه داده این محیط کامل نیست؛ مهاجرت مجوزهای نتایج باید اعمال شود." }, { status: 409, headers: NO_STORE });
    if (error.code === "23503") return NextResponse.json({ error: "ارتباط ورزشکار، تیم یا مسابقه با سازمان فعال معتبر نیست." }, { status: 409, headers: NO_STORE });
    if (error.code === "23514") return NextResponse.json({ error: "اطلاعات نتیجه با قواعد ثبت مسابقه سازگار نیست." }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ error: "ثبت نتیجه ناموفق بود؛ ارتباط ورزشکار/تیم و رویداد با سازمان را بررسی کنید." }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json({ result: { ...data, medal_type: medalForRank(rank) } }, { status: 201, headers: NO_STORE });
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
    .select("id,event_id,member_id,team_id,status,is_public,approval_status")
    .eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentError) {
    if (isMissingResultColumn(currentError)) return migrationPending();
    return NextResponse.json({ error: "بررسی نتیجه پیش از تغییر ناموفق بود." }, { status: 500, headers: NO_STORE });
  }
  if (!current) return NextResponse.json({ error: "نتیجه در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (current.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل تغییر نیست." }, { status: 409, headers: NO_STORE });

  if (action) {
    if (action === "approve" || action === "reject") {
      // Editing a published result automatically withdraws it and sends it back for review.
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
      status: "voided", change_reason: reason,
    }).eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
      .eq("is_public", false)
      .select("id,status,is_public,voided_at,voided_by,void_reason").maybeSingle();
    if (error) return NextResponse.json({ error: "ابطال نتیجه ناموفق بود." }, { status: 400, headers: NO_STORE });
    if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ result: data }, { headers: NO_STORE });
  }

  if (("member_id" in input && (typeof input.member_id !== "string" || !UUID.test(input.member_id))) ||
      ("team_id" in input && (typeof input.team_id !== "string" || !UUID.test(input.team_id))) ||
      ("member_id" in input && "team_id" in input)) {
    return NextResponse.json({ error: "برای اصلاح نتیجه، فقط یک شناسه معتبر ورزشکار یا تیم ارسال کنید." }, { status: 400, headers: NO_STORE });
  }
  if ("event_id" in input && (typeof input.event_id !== "string" || !UUID.test(input.event_id))) {
    return NextResponse.json({ error: "شناسه مسابقه برای اصلاح معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  if (current.is_public) return NextResponse.json({ error: "نتیجه منتشرشده ابتدا باید از انتشار خارج شود." }, { status: 409, headers: NO_STORE });

  if (typeof input.member_id === "string") {
    const { data: member, error } = await context.supabase.from("sports_members").select("id")
      .eq("id", input.member_id).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !member) return NextResponse.json({ error: "ورزشکار انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  }
  const effectiveEventId = typeof input.event_id === "string" ? input.event_id : current.event_id;
  const { data: event, error: eventError } = await context.supabase.from("sports_events").select("id,event_date,sport_catalogue_id")
    .eq("id", effectiveEventId).eq("tenant_id", context.tenantId).maybeSingle();
  if (eventError || !event) return NextResponse.json({ error: "مسابقه انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if (Date.parse(event.event_date) > Date.now()) return NextResponse.json({ error: "نتیجه فقط به مسابقه‌ای با تاریخ گذشته متصل می‌شود." }, { status: 409, headers: NO_STORE });

  const effectiveTeamId = typeof input.team_id === "string" ? input.team_id : ("member_id" in input ? null : current.team_id);
  if (effectiveTeamId) {
    const { data: team, error: teamError } = await context.supabase.from("sports_teams")
      .select("id,sport_catalogue_id,status").eq("id", effectiveTeamId).eq("tenant_id", context.tenantId).eq("status", "active").maybeSingle();
    if (teamError || !team) return NextResponse.json({ error: "تیم انتخاب‌شده در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
    if (team.sport_catalogue_id !== event.sport_catalogue_id) return NextResponse.json({ error: "رشته تیم و مسابقه باید یکسان باشد." }, { status: 409, headers: NO_STORE });
  }

  const has = (key: string) => Object.prototype.hasOwnProperty.call(input, key);
  const update: Record<string, unknown> = { change_reason: reason };

  if (has("score")) {
    const score = input.score == null || input.score === "" ? null : Number(input.score);
    if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) {
      return NextResponse.json({ error: "امتیاز معتبر نیست." }, { status: 400, headers: NO_STORE });
    }
    update.score = score;
  }
  if (has("rank")) {
    const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
    if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) {
      return NextResponse.json({ error: "رتبه معتبر نیست." }, { status: 400, headers: NO_STORE });
    }
    update.rank = rank;
  }
  if (has("notes")) {
    const notes = input.notes == null ? null : typeof input.notes === "string" ? input.notes.trim() : undefined;
    if (notes === undefined || (notes !== null && notes.length > 2000)) {
      return NextResponse.json({ error: "توضیحات معتبر نیست یا بیش از حد طولانی است." }, { status: 400, headers: NO_STORE });
    }
    update.notes = notes;
  }
  if (has("category_label")) {
    const categoryLabel = input.category_label == null || input.category_label === "" ? null
      : typeof input.category_label === "string" ? input.category_label.trim() : undefined;
    if (categoryLabel === undefined || (categoryLabel !== null && categoryLabel.length > 120)) {
      return NextResponse.json({ error: "عنوان رده یا ماده معتبر نیست." }, { status: 400, headers: NO_STORE });
    }
    update.category_label = categoryLabel;
  }

  const hasContentChange = ["score", "rank", "notes", "category_label", "member_id", "team_id", "event_id"]
    .some(has);
  if (!hasContentChange) {
    return NextResponse.json({ error: "هیچ فیلدی برای اصلاح نتیجه ارسال نشده است." }, { status: 400, headers: NO_STORE });
  }

  // Any substantive edit withdraws publication and restarts the review gate.
  update.is_public = false;
  update.published_at = null;
  update.published_by = null;
  update.approval_status = "pending";
  update.reviewed_at = null;
  update.reviewed_by = null;
  update.review_reason = null;
  if (typeof input.member_id === "string") {
    update.member_id = input.member_id;
    update.team_id = null;
  }
  if (typeof input.team_id === "string") {
    update.team_id = input.team_id;
    update.member_id = null;
  }
  if (typeof input.event_id === "string") update.event_id = input.event_id;

  const { data, error } = await context.supabase.from("sports_results").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId).eq("status", "active")
    .eq("approval_status", current.approval_status)
    .select("id,member_id,team_id,event_id,score,rank,category_label,notes,status,is_public,approval_status,reviewed_at,reviewed_by,review_reason").maybeSingle();
  if (isMissingResultColumn(error)) return migrationPending();
  if (error?.code === "42501") return NextResponse.json({ error: "مجوزهای اصلاح نتیجه در پایگاه داده این محیط کامل نیست؛ مهاجرت مجوزهای نتایج باید اعمال شود." }, { status: 409, headers: NO_STORE });
  if (error?.code === "23503") return NextResponse.json({ error: "ارتباط عضو یا مسابقه با سازمان فعال معتبر نیست؛ شناسه‌ها را بررسی کنید." }, { status: 409, headers: NO_STORE });
  if (error?.code === "23514") return NextResponse.json({ error: "اصلاح با قواعد گردش نتیجه سازگار نیست؛ وضعیت نتیجه و دلیل تغییر را بررسی کنید." }, { status: 409, headers: NO_STORE });
  if (error) return NextResponse.json({ error: "اصلاح نتیجه انجام نشد؛ خطای ذخیره‌سازی در پایگاه داده رخ داد." }, { status: 400, headers: NO_STORE });
  if (!data) return NextResponse.json({ error: "وضعیت نتیجه هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی کنید." }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ result: { ...data, medal_type: medalForRank(data.rank == null ? null : Number(data.rank)) } }, { headers: NO_STORE });
}
