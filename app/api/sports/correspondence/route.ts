import { NextRequest, NextResponse } from "next/server";
import { isOneOf, dateOnlyOrNull, optionalText, requiredText, UUID_PATTERN } from "@/lib/admin-support/validation";
import { canManageDocuments } from "@/lib/tenancy/permissions";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const directions = ["incoming","outgoing","internal"] as const;
const fields = "id,tenant_id,direction,reference_number,subject,sender_label,recipient_label,occurred_on,notes,status,created_at,updated_at,archived_at";

async function contextFor(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageDocuments(context.role)) return { context: null, response: NextResponse.json({ error: "پرونده‌های مکاتبات فقط برای مالک یا مدیر قابل مشاهده و مدیریت است." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await contextFor(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase.from("sports_correspondence_records")
    .select(fields).eq("tenant_id", result.context.tenantId).order("occurred_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: "دریافت دفتر مکاتبات ناموفق بود؛ schema یا دسترسی را بررسی کنید." }, { status: 503, headers: noStore });
  return NextResponse.json({ records: data ?? [] }, { headers: noStore });
}

function parseRecord(input: Record<string, unknown>) {
  const direction = input.direction;
  const reference = optionalText(input.reference_number, 100);
  const subject = requiredText(input.subject, 2, 240);
  const sender = optionalText(input.sender_label, 180);
  const recipient = optionalText(input.recipient_label, 180);
  const occurredOn = dateOnlyOrNull(input.occurred_on);
  const notes = optionalText(input.notes, 4000);
  if (!isOneOf(direction, directions) || reference === undefined || !subject || sender === undefined || recipient === undefined || occurredOn === undefined || notes === undefined) return null;
  return { direction, reference_number: reference, subject, sender_label: sender, recipient_label: recipient, occurred_on: occurredOn, notes };
}

export async function POST(request: NextRequest) {
  const result = await contextFor(request);
  if (!result.context) return result.response!;
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const parsed = parseRecord(raw as Record<string, unknown>);
  if (!parsed) return NextResponse.json({ error: "جهت، موضوع، تاریخ یا مشخصات اختیاری مکاتبه معتبر نیست." }, { status: 400, headers: noStore });
  const { data, error } = await result.context.supabase.from("sports_correspondence_records")
    .insert({ tenant_id: result.context.tenantId, ...parsed }).select(fields).single();
  if (error || !data) {
    const status = error?.code === "23505" ? 409 : error?.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: error?.code === "23505" ? "این شماره مرجع قبلاً ثبت شده است." : "ثبت مکاتبه انجام نشد." }, { status, headers: noStore });
  }
  return NextResponse.json({ record: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await contextFor(request);
  if (!result.context) return result.response!;
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID_PATTERN.test(input.id) || !["update","close","reopen","archive","restore"].includes(String(input.action))) {
    return NextResponse.json({ error: "شناسه یا عملیات معتبر نیست." }, { status: 400, headers: noStore });
  }
  const reason = requiredText(input.change_reason, 5, 500);
  if (!reason) return NextResponse.json({ error: "برای تغییر وضعیت یا اصلاح، دلیل حداقل ۵ نویسه‌ای لازم است." }, { status: 400, headers: noStore });
  const { data: current, error: currentError } = await result.context.supabase.from("sports_correspondence_records")
    .select("id,status").eq("tenant_id", result.context.tenantId).eq("id", input.id).maybeSingle();
  if (currentError) return NextResponse.json({ error: "دریافت پرونده مکاتبه ناموفق بود." }, { status: 500, headers: noStore });
  if (!current) return NextResponse.json({ error: "مکاتبه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  const targetStatus: Record<string, string> = { close: "closed", reopen: "open", archive: "archived", restore: "open" };
  const nextStatus = targetStatus[String(input.action)];
  if (nextStatus && !((input.action === "close" && current.status === "open") || (input.action === "reopen" && current.status === "closed") || (input.action === "archive" && current.status !== "archived") || (input.action === "restore" && current.status === "archived"))) {
    return NextResponse.json({ error: "وضعیت فعلی با این عملیات سازگار نیست." }, { status: 409, headers: noStore });
  }
  let update: Record<string, unknown> = { change_reason: reason };
  if (nextStatus) update.status = nextStatus;
  if (input.action === "update") {
    const parsed = parseRecord(input);
    if (!parsed) return NextResponse.json({ error: "جهت، موضوع، تاریخ یا مشخصات اختیاری مکاتبه معتبر نیست." }, { status: 400, headers: noStore });
    update = { ...update, ...parsed };
  }
  const { data, error } = await result.context.supabase.from("sports_correspondence_records").update(update)
    .eq("tenant_id", result.context.tenantId).eq("id", input.id).select(fields).maybeSingle();
  if (error || !data) {
    const status = error?.code === "23505" ? 409 : error?.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: error?.code === "23505" ? "این شماره مرجع قبلاً ثبت شده است." : "ذخیره تغییر مکاتبه انجام نشد." }, { status, headers: noStore });
  }
  return NextResponse.json({ record: data }, { headers: noStore });
}
