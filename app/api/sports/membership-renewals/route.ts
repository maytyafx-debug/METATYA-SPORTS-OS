import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const managers = new Set(["owner", "admin", "registration_manager"]);

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مشاهده صف تمدید را دارد." }, { status: 403, headers: noStore });

  const { data: requests, error } = await context.supabase
    .from("sports_membership_renewal_requests")
    .select("id,member_id,requested_by,note,status,review_note,created_at,reviewed_at")
    .eq("tenant_id", context.tenantId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: "دریافت درخواست‌های تمدید ناموفق بود." }, { status: 503, headers: noStore });

  const memberIds = [...new Set((requests ?? []).map((item) => item.member_id))];
  const { data: members, error: membersError } = memberIds.length
    ? await context.supabase.from("sports_members")
        .select("id,full_name,membership_number,status,membership_expires_at")
        .eq("tenant_id", context.tenantId).in("id", memberIds)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "دریافت پرونده اعضا ناموفق بود." }, { status: 503, headers: noStore });

  const byId = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    requests: (requests ?? []).map((item) => ({ ...item, member: byId.get(item.member_id) ?? null })),
  }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه بررسی تمدید را دارد." }, { status: 403, headers: noStore });

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 8192) return NextResponse.json({ error: "حجم درخواست بیش از حد مجاز است." }, { status: 413, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار تصمیم معتبر نیست." }, { status: 400, headers: noStore });

  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  const decision = input.decision;
  const reviewNote = input.review_note == null || input.review_note === "" ? null : input.review_note;
  const expiry = input.membership_expires_at;
  if (!UUID.test(id) || !["approved", "rejected"].includes(String(decision)) ||
      (reviewNote !== null && (typeof reviewNote !== "string" || reviewNote.trim().length > 1000))) {
    return NextResponse.json({ error: "شناسه، تصمیم یا توضیح بررسی معتبر نیست." }, { status: 400, headers: noStore });
  }
  let expiryDate: string | null = null;
  if (decision === "approved") {
    if (typeof expiry !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(expiry) ||
        Number.isNaN(Date.parse(expiry)) || new Date(expiry).toISOString().slice(0, 10) !== expiry) {
      return NextResponse.json({ error: "برای تأیید تمدید، تاریخ اعتبار معتبر الزامی است." }, { status: 400, headers: noStore });
    }
    expiryDate = expiry;
  } else if (expiry != null && expiry !== "") {
    return NextResponse.json({ error: "برای رد درخواست نباید تاریخ اعتبار ارسال شود." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.rpc("review_sports_membership_renewal", {
    p_tenant_id: context.tenantId,
    p_request_id: id,
    p_decision: decision,
    p_review_note: typeof reviewNote === "string" ? reviewNote.trim() || null : null,
    p_membership_expires_at: expiryDate,
  });
  if (error) {
    const conflict = /already been decided|not found/i.test(error.message);
    return NextResponse.json({ error: conflict ? "درخواست پیدا نشد یا قبلاً بررسی شده است." : "ثبت تصمیم تمدید ناموفق بود." }, { status: conflict ? 409 : 400, headers: noStore });
  }
  return NextResponse.json({ request: data, message: decision === "approved" ? "تمدید تأیید و تاریخ اعتبار پرونده به‌روزرسانی شد." : "درخواست تمدید رد شد." }, { headers: noStore });
}
