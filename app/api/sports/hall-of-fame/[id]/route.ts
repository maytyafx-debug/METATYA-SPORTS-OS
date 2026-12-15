import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان می‌تواند وضعیت افتخار را تغییر دهد." }, { status: 403, headers: noStore });

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "شناسه افتخار معتبر نیست." }, { status: 400, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const status = (body as Record<string, unknown>).status;
  if (status !== "approved" && status !== "pending") return NextResponse.json({ error: "وضعیت درخواستی معتبر نیست." }, { status: 400, headers: noStore });

  const { data: current, error: readError } = await context.supabase.from("sports_honors")
    .select("id,subject_name,recipient_display,consent_status,minor_subject,guardian_consent_confirmed")
    .eq("id", id).eq("tenant_id", context.tenantId).maybeSingle();
  if (readError) return NextResponse.json({ error: "بررسی رضایت و پرونده ناموفق بود." }, { status: 503, headers: noStore });
  if (!current) return NextResponse.json({ error: "رکورد در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  if (status === "approved" && (current.consent_status === "revoked" || (Boolean(current.subject_name || current.recipient_display) && current.consent_status !== "approved") ||
      (current.minor_subject && !current.guardian_consent_confirmed))) {
    return NextResponse.json({ error: "بدون رضایت معتبر و تأیید سرپرست برای افراد زیر ۱۸ سال، انتشار مجاز نیست." }, { status: 409, headers: noStore });
  }
  const update = status === "approved"
    ? { is_public: true, published_at: new Date().toISOString(), published_by: context.user.id }
    : { is_public: false, published_at: null, published_by: null };
  const { data, error } = await context.supabase.from("sports_honors").update(update)
    .eq("id", id).eq("tenant_id", context.tenantId)
    .select("id,is_public,published_at").maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر وضعیت در مخزن یکپارچه انجام نشد." }, { status: 503, headers: noStore });
  if (!data) return NextResponse.json({ error: "رکورد در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ champion: data }, { headers: noStore });
}
