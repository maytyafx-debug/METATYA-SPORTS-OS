import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };
const isManager = (role: string) => role === "owner" || role === "admin";

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مشاهده فهرست ثبت‌نام مسابقه است." }, { status: 403, headers: NO_STORE });

  const eventId = request.nextUrl.searchParams.get("event_id");
  if (eventId && !UUID.test(eventId)) return NextResponse.json({ error: "شناسه مسابقه معتبر نیست." }, { status: 400, headers: NO_STORE });
  let query = context.supabase.from("sports_event_registrations")
    .select("id,event_id,member_id,registration_status,registration_note,reviewed_at,reviewed_by,created_at,updated_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });
  if (eventId) query = query.eq("event_id", eventId);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "دریافت ثبت‌نام‌های مسابقه ناموفق بود؛ migration ارتباطات باید روی محیط اجرا شده باشد." }, { status: 503, headers: NO_STORE });

  const memberIds = [...new Set((data ?? []).map((row) => row.member_id))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members").select("id,full_name,membership_number,sport_type,status")
        .eq("tenant_id", context.tenantId).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "اتصال فهرست مسابقه به بانک ورزشکاران ناموفق بود." }, { status: 500, headers: NO_STORE });
  const byId = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    registrations: (data ?? []).map((row) => ({ ...row, member: byId.get(row.member_id) ?? null })),
  }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به ثبت‌نام در مسابقه است." }, { status: 403, headers: NO_STORE });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: NO_STORE });
  const input = body as Record<string, unknown>;
  if (typeof input.event_id !== "string" || !UUID.test(input.event_id) ||
      !Array.isArray(input.member_ids) || input.member_ids.length < 1 || input.member_ids.length > 300 ||
      input.member_ids.some((id) => typeof id !== "string" || !UUID.test(id))) {
    return NextResponse.json({ error: "مسابقه و حداقل یک شناسه معتبر ورزشکار لازم است." }, { status: 400, headers: NO_STORE });
  }
  const memberIds = [...new Set(input.member_ids as string[])];
  const note = typeof input.registration_note === "string" ? input.registration_note.trim() : null;
  if (note && note.length > 1000) return NextResponse.json({ error: "یادداشت ثبت‌نام بیش از حد مجاز است." }, { status: 400, headers: NO_STORE });

  const [{ data: event, error: eventError }, { data: members, error: membersError }] = await Promise.all([
    context.supabase.from("sports_events").select("id,status,sport_catalogue_id,registration_opens_at,registration_closes_at,registration_capacity")
      .eq("id", input.event_id).eq("tenant_id", context.tenantId).maybeSingle(),
    context.supabase.from("sports_members").select("id,sport_catalogue_id,status")
      .eq("tenant_id", context.tenantId).in("id", memberIds),
  ]);
  if (eventError || membersError) return NextResponse.json({ error: "بررسی مسابقه و پرونده ورزشکاران ناموفق بود." }, { status: 500, headers: NO_STORE });
  if (!event || event.status === "cancelled") return NextResponse.json({ error: "مسابقه در سازمان فعال پیدا نشد." }, { status: 404, headers: NO_STORE });
  if ((members ?? []).length !== memberIds.length) return NextResponse.json({ error: "یک یا چند ورزشکار در بانک اطلاعات همین سازمان پیدا نشدند." }, { status: 404, headers: NO_STORE });
  if ((members ?? []).some((member) => member.status !== "active")) return NextResponse.json({ error: "فقط ورزشکاران دارای عضویت فعال به فهرست مسابقه افزوده می‌شوند." }, { status: 409, headers: NO_STORE });
  if (event.sport_catalogue_id && (members ?? []).some((member) => member.sport_catalogue_id !== event.sport_catalogue_id)) {
    return NextResponse.json({ error: "رشته ورزشی ورزشکار باید با رشته مسابقه یکسان باشد." }, { status: 409, headers: NO_STORE });
  }

  const now = Date.now();
  if (event.registration_opens_at && now < Date.parse(event.registration_opens_at)) return NextResponse.json({ error: "مهلت ثبت‌نام این مسابقه هنوز آغاز نشده است." }, { status: 409, headers: NO_STORE });
  if (event.registration_closes_at && now > Date.parse(event.registration_closes_at)) return NextResponse.json({ error: "مهلت ثبت‌نام این مسابقه به پایان رسیده است." }, { status: 409, headers: NO_STORE });

  const rows = memberIds.map((member_id) => ({
    tenant_id: context.tenantId, event_id: input.event_id, member_id,
    registration_status: "pending", registration_note: note,
  }));
  const { data, error } = await context.supabase.from("sports_event_registrations")
    .upsert(rows, { onConflict: "tenant_id,event_id,member_id", ignoreDuplicates: true })
    .select("id,event_id,member_id,registration_status,created_at");
  if (error) return NextResponse.json({ error: "ثبت ارتباط ورزشکاران با مسابقه انجام نشد." }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ registrations: data ?? [], submitted: memberIds.length }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: NO_STORE });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به بررسی ثبت‌نام مسابقه است." }, { status: 403, headers: NO_STORE });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id) ||
      !["pending", "approved", "rejected", "withdrawn"].includes(String(input.registration_status)) ||
      (input.registration_note !== undefined && input.registration_note !== null && typeof input.registration_note !== "string")) {
    return NextResponse.json({ error: "شناسه یا وضعیت ثبت‌نام معتبر نیست." }, { status: 400, headers: NO_STORE });
  }
  const note = typeof input.registration_note === "string" ? input.registration_note.trim() : null;
  if (note && note.length > 1000) return NextResponse.json({ error: "یادداشت بررسی بیش از حد مجاز است." }, { status: 400, headers: NO_STORE });
  const { data, error } = await context.supabase.from("sports_event_registrations").update({
    registration_status: input.registration_status, registration_note: note,
    reviewed_at: new Date().toISOString(), reviewed_by: context.user.id, updated_at: new Date().toISOString(),
  }).eq("id", input.id).eq("tenant_id", context.tenantId)
    .select("id,event_id,member_id,registration_status,registration_note,reviewed_at,reviewed_by").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "ثبت تصمیم مدیر برای ثبت‌نام مسابقه ناموفق بود." }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ registration: data }, { headers: NO_STORE });
}
