import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageDues } from "@/lib/tenancy/permissions";
import {
  isValidCardNumber,
  isValidShaba,
  normalizeCardNumber,
  normalizeShaba,
} from "@/lib/dues/bank-validation";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const tenant = await resolveTenant(request);
  if (!tenant.ok) return NextResponse.json({ error: tenant.error }, { status: tenant.status, headers: noStore });

  const { data, error } = await tenant.supabase.rpc("get_sports_payment_instructions", {
    p_tenant_id: tenant.tenantId,
  });
  if (error) return NextResponse.json({ error: "دریافت اطلاعات پرداخت ناموفق بود." }, { status: 500, headers: noStore });

  return NextResponse.json(
    { instructions: data ?? null, can_manage: canManageDues(tenant.role) },
    { headers: noStore },
  );
}

export async function PUT(request: NextRequest) {
  const tenant = await resolveTenant(request);
  if (!tenant.ok) return NextResponse.json({ error: tenant.error }, { status: tenant.status, headers: noStore });
  if (!canManageDues(tenant.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر می‌تواند اطلاعات پرداخت را تغییر دهد." }, { status: 403, headers: noStore });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400, headers: noStore });

  const bankName = String(body.bank_name ?? "").trim();
  const holder = String(body.account_holder_name ?? "").trim();
  const instructions = String(body.instructions ?? "").trim().slice(0, 2000) || null;

  if (bankName.length < 2 || bankName.length > 80) {
    return NextResponse.json({ error: "نام بانک معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (holder.length < 2 || holder.length > 120) {
    return NextResponse.json({ error: "نام صاحب حساب معتبر نیست." }, { status: 400, headers: noStore });
  }

  const cardRaw = String(body.card_number ?? "").trim();
  const ibanRaw = String(body.iban ?? "").trim();
  const card = cardRaw ? normalizeCardNumber(cardRaw) : null;
  const iban = ibanRaw ? normalizeShaba(ibanRaw) : null;

  if (!card && !iban) {
    return NextResponse.json({ error: "حداقل شماره کارت یا شبا را وارد کنید." }, { status: 400, headers: noStore });
  }
  if (card && !isValidCardNumber(card)) {
    return NextResponse.json({ error: "شماره کارت معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (iban && !isValidShaba(iban)) {
    return NextResponse.json({ error: "شماره شبا معتبر نیست؛ باید با IR شروع شود و ۲۴ رقم داشته باشد." }, { status: 400, headers: noStore });
  }

  const { data, error } = await tenant.supabase.rpc("set_sports_payment_instructions", {
    p_tenant_id: tenant.tenantId,
    p_bank_name: bankName,
    p_account_holder_name: holder,
    p_card_number: card,
    p_iban: iban,
    p_instructions: instructions,
  });
  if (error) return NextResponse.json({ error: "ذخیره اطلاعات پرداخت ناموفق بود." }, { status: 500, headers: noStore });

  return NextResponse.json({ instructions: data ?? null }, { headers: noStore });
}
