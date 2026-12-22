import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const runtime = "nodejs";
const BUCKET = "sports-member-dues-receipts";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const extensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

async function linkedMember(context: Awaited<ReturnType<typeof resolveTenant>>) {
  if (!context.ok || context.role !== "member") return null;
  const { data } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  return data?.member_id ?? null;
}

async function hasValidFileSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "application/pdf") return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (file.type === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "member") return NextResponse.json({ error: "این بخش برای حساب عضو ورزشکار است." }, { status: 403, headers: noStore });
  const memberId = await linkedMember(context);
  if (!memberId) return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });

  const { data, error } = await context.supabase.from("sports_member_dues_invoices")
    .select("id,period_label,amount,currency,due_date,status,issued_at,receipt_storage_path,receipt_uploaded_at,receipt_original_file_name")
    .eq("tenant_id", context.tenantId).eq("member_id", memberId)
    .in("status", ["issued", "paid"]).order("issued_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: "دریافت صورتحساب‌های شما ناموفق بود." }, { status: 500, headers: noStore });

  const invoices = await Promise.all((data ?? []).map(async (invoice) => {
    if (!invoice.receipt_storage_path) return { ...invoice, receipt_signed_url: null };
    const { data: signed } = await context.supabase.storage.from(BUCKET)
      .createSignedUrl(invoice.receipt_storage_path, 300);
    return { ...invoice, receipt_signed_url: signed?.signedUrl ?? null };
  }));
  return NextResponse.json({ invoices }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_FILE_SIZE + 64 * 1024) {
    return NextResponse.json({ error: "حجم درخواست بیش از حد مجاز است." }, { status: 413, headers: noStore });
  }
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "member") return NextResponse.json({ error: "فقط حساب عضو ورزشکار می‌تواند رسید ارسال کند." }, { status: 403, headers: noStore });
  const memberId = await linkedMember(context);
  if (!memberId) return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم بارگذاری معتبر نیست." }, { status: 400, headers: noStore });
  const invoiceId = form.get("invoice_id");
  const file = form.get("file");
  if (typeof invoiceId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invoiceId)
      || !(file instanceof File)) {
    return NextResponse.json({ error: "صورتحساب یا فایل انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (!file.size || file.size > MAX_FILE_SIZE || !extensions[file.type]) {
    return NextResponse.json({ error: "فایل باید PDF یا تصویر JPG، PNG یا WebP و حداکثر ۱۰ مگابایت باشد." }, { status: 400, headers: noStore });
  }
  if (!(await hasValidFileSignature(file))) {
    return NextResponse.json({ error: "محتوای فایل با نوع اعلام‌شده آن مطابقت ندارد." }, { status: 400, headers: noStore });
  }

  const { data: invoice, error: invoiceError } = await context.supabase.from("sports_member_dues_invoices")
    .select("id,status,receipt_storage_path").eq("id", invoiceId)
    .eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (invoiceError || !invoice || invoice.status !== "issued" || invoice.receipt_storage_path) {
    return NextResponse.json({ error: "صورتحساب برای بارگذاری رسید در دسترس نیست یا قبلاً رسید دریافت شده است." }, { status: 409, headers: noStore });
  }

  const storagePath = `${context.tenantId}/${memberId}/${invoiceId}/${randomUUID()}.${extensions[file.type]}`;
  const { error: uploadError } = await context.supabase.storage.from(BUCKET).upload(storagePath, file, {
    contentType: file.type, upsert: false, cacheControl: "3600",
  });
  if (uploadError) return NextResponse.json({ error: "بارگذاری امن فایل انجام نشد؛ تنظیمات فضای خصوصی را بررسی کنید." }, { status: 400, headers: noStore });

  const { data, error } = await context.supabase.rpc("submit_sports_member_dues_receipt", {
    p_tenant_id: context.tenantId,
    p_invoice_id: invoiceId,
    p_storage_path: storagePath,
    p_mime_type: file.type,
    p_file_size: file.size,
    p_original_file_name: file.name.slice(0, 200),
  });
  if (error || !data) {
    await context.supabase.storage.from(BUCKET).remove([storagePath]);
    return NextResponse.json({ error: "ثبت رسید برای صورتحساب انجام نشد؛ فایل موقت پاک‌سازی شد." }, { status: error?.code === "P0002" ? 409 : 400, headers: noStore });
  }
  return NextResponse.json({ receipt: data, message: "رسید با موفقیت ارسال شد و در انتظار تطبیق مدیر سازمان است." }, { status: 201, headers: noStore });
}
