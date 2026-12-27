import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedScopes = new Set(["public_name", "photo", "honors"]);

function managerOnly(role: string) {
  return canManageMemberships(role);
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managerOnly(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان مجاز به مشاهده درخواست‌های رضایت است." }, { status: 403, headers: noStore });

  const [{ data: requests, error }, { data: members, error: memberError }] = await Promise.all([
    context.supabase.from("sports_guardian_consent_requests")
      .select("id,member_id,requested_scopes,status,delivery_status,policy_version,created_by,created_at,cancelled_by,cancelled_at,cancellation_reason")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(200),
    context.supabase.from("sports_members")
      .select("id,full_name,status")
      .eq("tenant_id", context.tenantId).is("merged_into_member_id", null)
      .order("full_name", { ascending: true }).limit(500),
  ]);
  if (error || memberError) return NextResponse.json({ error: "دریافت درخواست‌ها یا فهرست پرونده‌ها ناموفق بود." }, { status: 500, headers: noStore });

  return NextResponse.json({
    requests: requests ?? [],
    members: members ?? [],
    delivery: { configured: false, status: "provider_unconfigured" },
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managerOnly(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان مجاز به ایجاد درخواست رضایت است." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id)
      || !Array.isArray(input.scopes) || input.scopes.length < 1 || input.scopes.length > 3
      || input.scopes.some((scope) => typeof scope !== "string" || !allowedScopes.has(scope))
      || new Set(input.scopes).size !== input.scopes.length) {
    return NextResponse.json({ error: "پرونده یا دامنه‌های رضایت معتبر نیستند." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.rpc("create_sports_guardian_consent_request", {
    p_tenant_id: context.tenantId,
    p_member_id: input.member_id,
    p_requested_scopes: input.scopes,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
    return NextResponse.json({ error: status === 404 ? "پرونده مرجع فعال پیدا نشد." : "ایجاد درخواست رضایت انجام نشد؛ وضعیت سن و دامنه رضایت را بررسی کنید." }, { status, headers: noStore });
  }

  return NextResponse.json({
    request_id: data,
    status: "pending_delivery",
    delivery_status: "provider_unconfigured",
    message: "درخواست ثبت شد؛ هنوز برای سرپرست ارسال نشده و هیچ رضایتی تأیید نشده است. اتصال سرویس امن ارسال و احراز سرپرست لازم است.",
  }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managerOnly(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان مجاز به لغو درخواست است." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (input.action !== "cancel" || typeof input.request_id !== "string" || !UUID.test(input.request_id)
      || (input.reason !== undefined && input.reason !== null && typeof input.reason !== "string")) {
    return NextResponse.json({ error: "عملیات یا شناسه درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : null;
  if (reason && reason.length > 500) return NextResponse.json({ error: "توضیح لغو نباید بیش از ۵۰۰ نویسه باشد." }, { status: 400, headers: noStore });

  const { data, error } = await context.supabase.rpc("cancel_sports_guardian_consent_request", {
    p_tenant_id: context.tenantId,
    p_request_id: input.request_id,
    p_reason: reason,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409;
    return NextResponse.json({ error: "لغو درخواست انجام نشد؛ ممکن است درخواست قبلاً لغو شده باشد." }, { status, headers: noStore });
  }
  return NextResponse.json({ cancelled: data === true }, { headers: noStore });
}
