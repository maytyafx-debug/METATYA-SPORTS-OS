import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageDues } from "@/lib/tenancy/permissions";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };
const PURPOSES = ["membership_registration", "membership_renewal", "competition_fee"] as const;
type Purpose = (typeof PURPOSES)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const tenant = await resolveTenant(request);
  if (!tenant.ok) return NextResponse.json({ error: tenant.error }, { status: tenant.status, headers: noStore });
  if (!canManageDues(tenant.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر می‌تواند درخواست پرداخت ایجاد کند." }, { status: 403, headers: noStore });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400, headers: noStore });

  const memberId = String(body.member_id ?? "");
  const purpose = String(body.purpose ?? "") as Purpose;
  const renewalRequestId = body.renewal_request_id ? String(body.renewal_request_id) : null;
  const competitionRegistrationId = body.competition_registration_id ? String(body.competition_registration_id) : null;

  if (!UUID.test(memberId)) return NextResponse.json({ error: "عضو انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  if (!PURPOSES.includes(purpose)) return NextResponse.json({ error: "نوع پرداخت معتبر نیست." }, { status: 400, headers: noStore });
  if (purpose === "membership_renewal" && !(renewalRequestId && UUID.test(renewalRequestId))) {
    return NextResponse.json({ error: "برای تمدید باید درخواست تمدید مشخص شود." }, { status: 400, headers: noStore });
  }
  if (purpose === "competition_fee" && !(competitionRegistrationId && UUID.test(competitionRegistrationId))) {
    return NextResponse.json({ error: "برای هزینهٔ مسابقه باید ثبت‌نام مسابقه مشخص شود." }, { status: 400, headers: noStore });
  }

  // مبلغ هزینهٔ مسابقه در RPC از خود رویداد خوانده می‌شود و ورودی کلاینت نادیده گرفته می‌شود.
  let amount: number | null = null;
  if (purpose !== "competition_fee") {
    const parsed = Number(body.amount);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1_000_000_000_000) {
      return NextResponse.json({ error: "مبلغ باید عدد صحیح و مثبت (تومان) باشد." }, { status: 400, headers: noStore });
    }
    amount = parsed;
  }

  const periodLabel = String(body.period_label ?? "").trim().slice(0, 80) || null;
  const dueDate = body.due_date ? String(body.due_date) : null;

  const { data, error } = await tenant.supabase.rpc("create_sports_payment_request", {
    p_tenant_id: tenant.tenantId,
    p_member_id: memberId,
    p_purpose: purpose,
    p_amount: amount,
    p_currency: "تومان",
    p_period_label: periodLabel,
    p_due_date: dueDate,
    p_renewal_request_id: renewalRequestId,
    p_competition_registration_id: competitionRegistrationId,
  });
  if (error) {
    return NextResponse.json({ error: "ایجاد درخواست پرداخت ناموفق بود؛ شرایط (عضو، مسابقه یا مبلغ) را بررسی کنید." }, { status: 422, headers: noStore });
  }

  return NextResponse.json({ invoice: data }, { status: 201, headers: noStore });
}
