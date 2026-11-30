import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function note(value: unknown): string | null | undefined {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > 1000) return undefined;
  return value.trim();
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });

  const eventId = request.nextUrl.searchParams.get("event_id");
  if (eventId && !UUID.test(eventId)) {
    return NextResponse.json({ error: "شناسه رویداد معتبر نیست." }, { status: 400, headers: noStore });
  }

  let query = context.supabase
    .from("sports_event_registrations")
    .select("id,event_id,member_id,status,applicant_note,decision_note,reviewed_at,created_at,updated_at")
    .eq("tenant_id", context.tenantId)
    .order("created_at", { ascending: false });

  if (eventId) query = query.eq("event_id", eventId);
  if (context.role === "member") query = query.eq("submitted_by", context.user.id);
  else if (!["owner", "admin", "referee"].includes(context.role)) {
    return NextResponse.json({ error: "اجازه مشاهده ثبت‌نام مسابقات را ندارید." }, { status: 403, headers: noStore });
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "دریافت ثبت‌نام‌ها ناموفق بود." }, { status: 500, headers: noStore });
  const memberIds = [...new Set((data ?? []).map((item) => item.member_id))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members")
        .select("id,full_name,membership_number")
        .eq("tenant_id", context.tenantId).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "دریافت مشخصات پرونده‌های ثبت‌نام ناموفق بود." }, { status: 503, headers: noStore });
  const memberById = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    registrations: (data ?? []).map((item) => ({ ...item, member: memberById.get(item.member_id) ?? null })),
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "member") {
    return NextResponse.json({ error: "ثبت‌نام مسابقه فقط از حساب فعال ورزشکار انجام می‌شود." }, { status: 403, headers: noStore });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 8192) return NextResponse.json({ error: "حجم درخواست بیش از حد مجاز است." }, { status: 413, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const eventId = typeof input.event_id === "string" ? input.event_id : "";
  const applicantNote = note(input.applicant_note);
  if (!UUID.test(eventId) || applicantNote === undefined) {
    return NextResponse.json({ error: "شناسه رویداد یا توضیحات درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data: account, error: accountError } = await context.supabase
    .from("sports_member_accounts")
    .select("member_id")
    .eq("tenant_id", context.tenantId)
    .eq("user_id", context.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json({ error: "پرونده فعال ورزشکاری به این حساب متصل نیست." }, { status: 403, headers: noStore });
  }

  const { data: member, error: memberError } = await context.supabase
    .from("sports_members")
    .select("id,status")
    .eq("tenant_id", context.tenantId)
    .eq("id", account.member_id)
    .maybeSingle();
  if (memberError || member?.status !== "active") {
    return NextResponse.json({ error: "وضعیت عضویت برای ثبت‌نام مسابقه مجاز نیست." }, { status: 403, headers: noStore });
  }

  const { data, error } = await context.supabase
    .from("sports_event_registrations")
    .insert({
      tenant_id: context.tenantId,
      event_id: eventId,
      member_id: account.member_id,
      submitted_by: context.user.id,
      applicant_note: applicantNote,
    })
    .select("id,event_id,member_id,status,applicant_note,created_at")
    .single();

  if (error) {
    const capacityOrClosed = /capacity|registration is not open|deadline has passed|event not found/i.test(error.message);
    const duplicate = error.code === "23505";
    return NextResponse.json(
      { error: duplicate ? "برای این رویداد قبلاً درخواست ثبت کرده‌اید." : capacityOrClosed ? "ثبت‌نام این رویداد بسته شده یا ظرفیت آن تکمیل است." : "ثبت درخواست مسابقه ممکن نشد." },
      { status: duplicate ? 409 : capacityOrClosed ? 409 : 400, headers: noStore },
    );
  }

  return NextResponse.json({ registration: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });

  const isAdmin = ["owner", "admin"].includes(context.role);
  const isMember = context.role === "member";
  if (!isAdmin && !isMember) {
    return NextResponse.json({ error: "اجازه تغییر وضعیت این درخواست را ندارید." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  const status = input.status;
  const decisionNote = note(input.decision_note);
  if (!UUID.test(id) || !["approved", "rejected", "withdrawn"].includes(String(status)) || decisionNote === undefined) {
    return NextResponse.json({ error: "شناسه، وضعیت یا توضیح تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (isMember && (status !== "withdrawn" || decisionNote !== null)) {
    return NextResponse.json({ error: "ورزشکار فقط می‌تواند درخواست در انتظار بررسی خود را پس بگیرد." }, { status: 403, headers: noStore });
  }
  if (isAdmin && status === "withdrawn") {
    return NextResponse.json({ error: "مدیر باید درخواست را تأیید یا رد کند." }, { status: 400, headers: noStore });
  }

  const update = isAdmin
    ? { status, decision_note: decisionNote, reviewed_by: context.user.id }
    : { status: "withdrawn" as const };
  let query = context.supabase
    .from("sports_event_registrations")
    .update(update)
    .eq("tenant_id", context.tenantId)
    .eq("id", id)
    .eq("status", "submitted");
  if (isMember) query = query.eq("submitted_by", context.user.id);

  const { data, error } = await query
    .select("id,event_id,member_id,status,decision_note,reviewed_by,reviewed_at,updated_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "ثبت تغییر وضعیت ناموفق بود؛ ظرفیت رویداد را بررسی کنید." }, { status: 409, headers: noStore });
  if (!data) return NextResponse.json({ error: "درخواست یافت نشد یا قبلاً بررسی شده است." }, { status: 404, headers: noStore });
  return NextResponse.json({ registration: data }, { headers: noStore });
}
