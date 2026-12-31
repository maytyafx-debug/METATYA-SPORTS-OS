import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const runtime = "nodejs";
const BUCKET = "sports-result-images";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function validImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (file.type === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (context.role !== "owner" && context.role !== "admin") {
    return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مدیریت تصویر نتیجه است." }, { status: 403, headers: noStore }) };
  }
  return { context, response: null };
}

export async function POST(request: NextRequest) {
  const auth = await managerContext(request);
  if (auth.response) return auth.response;
  const context = auth.context;
  if (!context) return NextResponse.json({ error: "دسترسی معتبر نیست." }, { status: 403, headers: noStore });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم تصویر معتبر نیست." }, { status: 400, headers: noStore });
  const resultId = form.get("result_id");
  const file = form.get("file");
  if (typeof resultId !== "string" || !UUID.test(resultId) || !(file instanceof File) || !file.size) {
    return NextResponse.json({ error: "شناسه نتیجه یا فایل تصویر معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (form.get("publication_permission_confirmed") !== "true") {
    return NextResponse.json({ error: "برای بارگذاری تصویر، تأیید مجاز بودن استفاده و انتشار آن لازم است." }, { status: 400, headers: noStore });
  }
  if (file.size > MAX_FILE_SIZE || !extensions[file.type] || !(await validImage(file))) {
    return NextResponse.json({ error: "تصویر باید JPG، PNG یا WebP معتبر و حداکثر ۵ مگابایت باشد." }, { status: 400, headers: noStore });
  }
  const { data: result, error: resultError } = await context.supabase.from("sports_results")
    .select("id,result_image_path,status").eq("id", resultId).eq("tenant_id", context.tenantId).maybeSingle();
  if (resultError || !result) return NextResponse.json({ error: "نتیجه در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  if (result.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل ویرایش نیست." }, { status: 409, headers: noStore });

  const path = context.tenantId + "/" + resultId + "/" + randomUUID() + "." + extensions[file.type];
  const { error: uploadError } = await context.supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type, upsert: false, cacheControl: "3600",
  });
  if (uploadError) return NextResponse.json({ error: "بارگذاری تصویر در مخزن خصوصی ناموفق بود." }, { status: 400, headers: noStore });
  const { data: updated, error: updateError } = await context.supabase.from("sports_results")
    .update({
      result_image_path: path,
      change_reason: "تصویر نتیجه بارگذاری یا جایگزین شد؛ نیازمند بررسی مجدد.",
      is_public: false, published_at: null, published_by: null,
      approval_status: "pending", reviewed_at: null, reviewed_by: null, review_reason: null,
    })
    .eq("id", resultId).eq("tenant_id", context.tenantId).eq("status", "active")
    .select("id,result_image_path").maybeSingle();
  if (updateError || !updated) {
    await context.supabase.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: "ثبت تصویر نتیجه ناموفق بود؛ فایل جدید پاک‌سازی شد." }, { status: 400, headers: noStore });
  }
  if (result.result_image_path && result.result_image_path !== path) {
    await context.supabase.storage.from(BUCKET).remove([result.result_image_path]);
  }
  const { data: signed } = await context.supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  return NextResponse.json({ result: { id: updated.id, result_image_url: signed?.signedUrl ?? null }, message: "تصویر نتیجه ذخیره و جایگزین شد." }, { headers: noStore });
}

export async function DELETE(request: NextRequest) {
  const auth = await managerContext(request);
  if (auth.response) return auth.response;
  const context = auth.context;
  if (!context) return NextResponse.json({ error: "دسترسی معتبر نیست." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof (body as Record<string, unknown>).result_id !== "string") {
    return NextResponse.json({ error: "شناسه نتیجه معتبر نیست." }, { status: 400, headers: noStore });
  }
  const resultId = (body as Record<string, unknown>).result_id as string;
  if (!UUID.test(resultId)) return NextResponse.json({ error: "شناسه نتیجه معتبر نیست." }, { status: 400, headers: noStore });
  const { data: result, error } = await context.supabase.from("sports_results")
    .select("id,result_image_path,status").eq("id", resultId).eq("tenant_id", context.tenantId).maybeSingle();
  if (error || !result) return NextResponse.json({ error: "نتیجه پیدا نشد." }, { status: 404, headers: noStore });
  if (result.status !== "active") return NextResponse.json({ error: "نتیجه باطل‌شده قابل ویرایش نیست." }, { status: 409, headers: noStore });
  const { data: updated, error: updateError } = await context.supabase.from("sports_results")
    .update({
      result_image_path: null,
      change_reason: "تصویر نتیجه حذف شد؛ نتیجه برای بررسی مجدد به صف بازگشت.",
      is_public: false,
      published_at: null,
      published_by: null,
      approval_status: "pending",
      reviewed_at: null,
      reviewed_by: null,
      review_reason: null,
    })
    .eq("id", resultId).eq("tenant_id", context.tenantId).eq("status", "active")
    .select("id").maybeSingle();
  if (updateError || !updated) return NextResponse.json({ error: "حذف تصویر از نتیجه ناموفق بود." }, { status: 400, headers: noStore });
  if (result.result_image_path) await context.supabase.storage.from(BUCKET).remove([result.result_image_path]);
  return NextResponse.json({ result: { id: resultId, result_image_url: null }, message: "تصویر از نتیجه حذف شد؛ خود نتیجه حفظ شده است." }, { headers: noStore });
}
