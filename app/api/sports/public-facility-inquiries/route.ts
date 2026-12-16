import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin", "staff"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "دسترسی به صف درخواست‌های عمومی مجاز نیست." }, { status: 403, headers: noStore });
  const { data, error } = await context.supabase.from("sports_public_facility_inquiries")
    .select("id,facility_id,applicant_name,contact_phone,contact_email,requested_starts_at,requested_ends_at,attendee_count,purpose,status,review_note,reviewed_at,created_at,sports_facilities!inner(name)")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: "دریافت صف درخواست‌ها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ inquiries: data ?? [] }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مسئول مجاز می‌تواند درخواست را بررسی کند." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار تصمیم معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const id = input.id;
  const status = input.status;
  const note = typeof input.review_note === "string" && input.review_note.trim() ? input.review_note.trim() : null;
  if (typeof id !== "string" || !UUID.test(id) ||
      !["accepted_for_followup", "needs_info", "rejected"].includes(String(status)) ||
      (note !== null && note.length > 1000)) {
    return NextResponse.json({ error: "شناسه یا وضعیت بررسی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_public_facility_inquiries").update({
    status, review_note: note, reviewed_by: context.user.id, reviewed_at: new Date().toISOString(),
  }).eq("id", id).eq("tenant_id", context.tenantId).eq("status", "pending")
    .select("id,status,review_note,reviewed_at").maybeSingle();
  if (error) return NextResponse.json({ error: "ثبت تصمیم بررسی ناموفق بود." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "درخواست در صف فعال پیدا نشد یا قبلاً بررسی شده است." }, { status: 404, headers: noStore });
  return NextResponse.json({ inquiry: data, message: status === "accepted_for_followup"
    ? "درخواست برای پیگیری پذیرفته شد؛ هنوز رزرو قطعی نیست و باید از گردش‌کار رزرو داخلی ثبت و تأیید شود."
    : "وضعیت درخواست به‌روزرسانی شد." }, { headers: noStore });
}
