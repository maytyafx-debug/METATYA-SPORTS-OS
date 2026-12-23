import { NextRequest, NextResponse } from "next/server";
import suggestedDues from "@/config/dues/rate-suggestions.json";
import { canManageDues } from "@/lib/tenancy/permissions";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import {
  isActiveTariffConfigured,
  isAmountCurrencyPairValid,
  isValidDateOnly,
  parseOptionalAmount,
  parseOptionalCurrency,
} from "@/lib/dues/validation";

const noStore = { "Cache-Control": "private, no-store" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tariffStatuses = new Set(["draft", "active", "archived"]);
const invoiceActions = new Set(["paid", "waived", "void"]);

type ManagerContext = Extract<Awaited<ReturnType<typeof resolveTenant>>, { ok: true }>;

async function managerContext(request: NextRequest): Promise<{ context: ManagerContext | null; response: NextResponse | null }> {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  }
  if (!canManageDues(context.role)) {
    return { context: null, response: NextResponse.json({ error: "فقط مالک یا مدیر سازمان اجازه مدیریت شهریه را دارد." }, { status: 403, headers: noStore }) };
  }
  return { context, response: null };
}

function parseObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length <= maxLength ? (text || null) : undefined;
}

function databaseStatus(code: string | undefined): number {
  if (code === "42501") return 403;
  if (code === "23505") return 409;
  if (code === "P0002") return 404;
  return 400;
}

export async function GET(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const { context } = result;

  const [tariffResult, invoiceResult, memberResult] = await Promise.all([
    context.supabase.from("sports_dues_tariffs")
      .select("id,name,description,amount,currency,cadence_label,status,config_suggestion_id,created_at,updated_at")
      .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(200),
    context.supabase.from("sports_member_dues_invoices")
      .select("id,member_id,tariff_id,period_label,amount,currency,due_date,status,issued_at,paid_at,receipt_reference,receipt_note,resolution_note,receipt_storage_path,receipt_uploaded_at,receipt_original_file_name,purpose,renewal_request_id,competition_registration_id")
      .eq("tenant_id", context.tenantId).order("issued_at", { ascending: false }).limit(500),
    context.supabase.from("sports_members")
      .select("id,full_name,membership_number,status,identity_review_status")
      .eq("tenant_id", context.tenantId)
      .or("status.eq.active,and(status.eq.inactive,identity_review_status.eq.verified)")
      .order("full_name", { ascending: true }).limit(1000),
  ]);
  if (tariffResult.error || invoiceResult.error || memberResult.error) {
    return NextResponse.json({ error: "دریافت اطلاعات تعرفه و صورتحساب ناموفق بود." }, { status: 500, headers: noStore });
  }
  const invoices = await Promise.all((invoiceResult.data ?? []).map(async (invoice) => {
    if (!invoice.receipt_storage_path) return { ...invoice, receipt_signed_url: null };
    const { data: signed } = await context.supabase.storage.from("sports-member-dues-receipts")
      .createSignedUrl(invoice.receipt_storage_path, 300);
    return { ...invoice, receipt_signed_url: signed?.signedUrl ?? null };
  }));
  return NextResponse.json({
    tariffs: tariffResult.data ?? [],
    invoices,
    members: memberResult.data ?? [],
    suggestions: suggestedDues.tariffs,
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const { context } = result;
  const input = parseObject(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });

  if (input.action === "create_suggested_tariff") {
    if (typeof input.suggestion_id !== "string") {
      return NextResponse.json({ error: "شناسه پیشنهاد تعرفه معتبر نیست." }, { status: 400, headers: noStore });
    }
    const suggestion = suggestedDues.tariffs.find((item) => item.id === input.suggestion_id);
    if (!suggestion) return NextResponse.json({ error: "پیشنهاد تعرفه در تنظیمات محلی پیدا نشد." }, { status: 404, headers: noStore });
    const { data, error } = await context.supabase.from("sports_dues_tariffs").insert({
      tenant_id: context.tenantId,
      name: suggestion.name,
      description: suggestion.description,
      amount: suggestion.amount,
      currency: suggestion.currency,
      cadence_label: suggestion.cadence_label,
      config_suggestion_id: suggestion.id,
      created_by: context.user.id,
    }).select("id,name,description,amount,currency,cadence_label,status,config_suggestion_id,created_at,updated_at").single();
    if (error || !data) {
      const status = databaseStatus(error?.code);
      const message = error?.code === "23505"
        ? "این پیشنهاد قبلاً برای سازمان به پیش‌نویس تبدیل شده است."
        : "ثبت پیشنهاد به‌صورت پیش‌نویس انجام نشد.";
      return NextResponse.json({ error: message }, { status, headers: noStore });
    }
    return NextResponse.json({ tariff: data }, { status: 201, headers: noStore });
  }

  if (input.action === "create_tariff") {
    const name = optionalText(input.name, 160);
    const description = optionalText(input.description, 1200);
    const cadenceLabel = optionalText(input.cadence_label, 80);
    const amount = parseOptionalAmount(input.amount);
    const currency = parseOptionalCurrency(input.currency);
    if (!name || name.length < 2 || description === undefined || cadenceLabel === undefined
        || amount === undefined || currency === undefined || !isAmountCurrencyPairValid(amount, currency)) {
      return NextResponse.json({ error: "نام تعرفه یا مبلغ و واحد پول واردشده معتبر نیست؛ مبلغ و واحد پول را با هم ثبت کنید." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.from("sports_dues_tariffs").insert({
      tenant_id: context.tenantId,
      name,
      description,
      amount,
      currency,
      cadence_label: cadenceLabel,
      created_by: context.user.id,
    }).select("id,name,description,amount,currency,cadence_label,status,config_suggestion_id,created_at,updated_at").single();
    if (error || !data) {
      return NextResponse.json({ error: "ثبت پیش‌نویس تعرفه انجام نشد." }, { status: databaseStatus(error?.code), headers: noStore });
    }
    return NextResponse.json({ tariff: data }, { status: 201, headers: noStore });
  }

  if (input.action === "issue_invoice") {
    if (typeof input.member_id !== "string" || !uuid.test(input.member_id)
        || typeof input.tariff_id !== "string" || !uuid.test(input.tariff_id)
        || typeof input.period_label !== "string" || input.period_label.trim().length < 1
        || input.period_label.trim().length > 80
        || (input.due_date !== null && input.due_date !== undefined && input.due_date !== "" && !isValidDateOnly(input.due_date))) {
      return NextResponse.json({ error: "عضو، تعرفه، دوره یا تاریخ سررسید معتبر نیست." }, { status: 400, headers: noStore });
    }
    const dueDate = typeof input.due_date === "string" && input.due_date ? input.due_date : null;
    const { data, error } = await context.supabase.rpc("create_sports_member_dues_invoice", {
      p_tenant_id: context.tenantId,
      p_member_id: input.member_id,
      p_tariff_id: input.tariff_id,
      p_period_label: input.period_label.trim(),
      p_due_date: dueDate,
    });
    if (error) return NextResponse.json({ error: "صدور صورتحساب ناموفق بود؛ تعرفه باید فعال و پرونده عضو فعال یا دارای هویت و مدارک تأییدشده باشد." }, { status: databaseStatus(error.code), headers: noStore });
    const invoice = Array.isArray(data) ? data[0] : data;
    if (!invoice) return NextResponse.json({ error: "صورتحساب ایجاد نشد." }, { status: 400, headers: noStore });
    return NextResponse.json({ invoice }, { status: 201, headers: noStore });
  }

  return NextResponse.json({ error: "نوع عملیات پشتیبانی نمی‌شود." }, { status: 400, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const { context } = result;
  const input = parseObject(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });

  if (input.action === "update_tariff") {
    if (typeof input.id !== "string" || !uuid.test(input.id)) {
      return NextResponse.json({ error: "شناسه تعرفه معتبر نیست." }, { status: 400, headers: noStore });
    }
    const name = optionalText(input.name, 160);
    const description = optionalText(input.description, 1200);
    const cadenceLabel = optionalText(input.cadence_label, 80);
    const amount = parseOptionalAmount(input.amount);
    const currency = parseOptionalCurrency(input.currency);
    const status = typeof input.status === "string" ? input.status : "";
    if (!name || name.length < 2 || description === undefined || cadenceLabel === undefined
        || amount === undefined || currency === undefined || !isAmountCurrencyPairValid(amount, currency)
        || !tariffStatuses.has(status)
        || (status === "active" && !isActiveTariffConfigured(amount, currency))) {
      return NextResponse.json({ error: "اطلاعات تعرفه معتبر نیست؛ برای فعال‌سازی باید مبلغ و واحد پول رسمی وارد شده باشد." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.from("sports_dues_tariffs").update({
      name,
      description,
      amount,
      currency,
      cadence_label: cadenceLabel,
      status,
      }).eq("id", input.id).eq("tenant_id", context.tenantId)
      .select("id,name,description,amount,currency,cadence_label,status,config_suggestion_id,created_at,updated_at").maybeSingle();
    if (error) return NextResponse.json({ error: "ویرایش تعرفه انجام نشد." }, { status: databaseStatus(error.code), headers: noStore });
    if (!data) return NextResponse.json({ error: "تعرفه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
    return NextResponse.json({ tariff: data }, { headers: noStore });
  }

  if (input.action === "invoice_status") {
    if (typeof input.id !== "string" || !uuid.test(input.id)
        || typeof input.status !== "string" || !invoiceActions.has(input.status)) {
      return NextResponse.json({ error: "شناسه صورتحساب یا وضعیت معتبر نیست." }, { status: 400, headers: noStore });
    }
    const receiptReference = optionalText(input.receipt_reference, 160);
    const note = optionalText(input.note, 1000);
    if (receiptReference === undefined || note === undefined
        || (input.status === "paid" && !receiptReference)
        || (input.status !== "paid" && !note)) {
      return NextResponse.json({ error: "برای ثبت پرداخت، شناسه رسیدِ تطبیق‌شده و برای معافیت/ابطال، دلیل لازم است." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.rpc("set_sports_member_dues_invoice_status", {
      p_tenant_id: context.tenantId,
      p_invoice_id: input.id,
      p_action: input.status,
      p_receipt_reference: receiptReference,
      p_note: note,
    });
    if (error) return NextResponse.json({ error: "تغییر وضعیت صورتحساب انجام نشد؛ فقط صورتحساب صادرشده قابل تعیین‌تکلیف است." }, { status: databaseStatus(error.code), headers: noStore });
    const invoice = Array.isArray(data) ? data[0] : data;
    if (!invoice) return NextResponse.json({ error: "صورتحساب در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
    return NextResponse.json({ invoice }, { headers: noStore });
  }

  return NextResponse.json({ error: "نوع عملیات پشتیبانی نمی‌شود." }, { status: 400, headers: noStore });
}
