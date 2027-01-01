import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const BUCKET = "sports-announcement-images";
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
};

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مدیریت تصویر خبر است." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

async function hasValidImageSignature(blob: Blob, contentType: string) {
  if (blob.size <= 0 || blob.size > MAX_FILE_SIZE) return false;
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (contentType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (contentType === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (contentType === "image/avif") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" && /avif|avis/.test(String.fromCharCode(...bytes.slice(8, 12)));
  return false;
}

export async function POST(request: NextRequest) {
  const auth = await managerContext(request);
  if (auth.response) return auth.response;
  const context = auth.context!;
  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({ error: "درخواست تصویر معتبر نیست." }, { status: 400, headers: noStore });
  const body = input as Record<string, unknown>;
  const id = body.announcement_id;
  if (typeof id !== "string" || !UUID.test(id)) return NextResponse.json({ error: "شناسه خبر معتبر نیست." }, { status: 400, headers: noStore });
  const { data: announcement, error: readError } = await context.supabase.from("sports_public_announcements")
    .select("id,image_path").eq("id", id).eq("tenant_id", context.tenantId).maybeSingle();
  if (readError || !announcement) return NextResponse.json({ error: "خبر در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  if (body.action === "prepare") {
    const contentType = typeof body.content_type === "string" ? body.content_type : "";
    const fileSize = typeof body.file_size === "number" ? body.file_size : 0;
    if (!extensions[contentType] || fileSize <= 0 || fileSize > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "تصویر باید JPG، PNG، WebP یا AVIF معتبر و حداکثر ۸ مگابایت باشد." }, { status: 400, headers: noStore });
    }
    const path = context.tenantId + "/" + id + "/" + randomUUID() + "." + extensions[contentType];
    const { data, error } = await context.supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
    if (error || !data?.token) return NextResponse.json({ error: "ساخت مجوز امن بارگذاری تصویر ناموفق بود." }, { status: 503, headers: noStore });
    return NextResponse.json({ path, token: data.token }, { headers: noStore });
  }

  if (body.action === "complete") {
    const path = typeof body.path === "string" ? body.path : "";
    if (!path.startsWith(context.tenantId + "/" + id + "/") || path.includes("..") || !/\.(jpg|png|webp|avif)$/i.test(path)) {
      return NextResponse.json({ error: "مسیر تصویر با پرونده خبر و سازمان فعال مطابقت ندارد." }, { status: 400, headers: noStore });
    }
    const { data: uploadedObject, error: downloadError } = await context.supabase.storage.from(BUCKET).download(path);
    const extension = path.split(".").pop()?.toLowerCase() ?? "";
    const contentType = Object.entries(extensions).find(([, value]) => value === extension)?.[0] ?? "";
    if (downloadError || !uploadedObject || !(await hasValidImageSignature(uploadedObject, contentType))) {
      await context.supabase.storage.from(BUCKET).remove([path]);
      return NextResponse.json({ error: "محتوای فایل با فرمت تصویر انتخاب‌شده مطابقت ندارد یا فایل ناقص است." }, { status: 400, headers: noStore });
    }
    const { data: updated, error: updateError } = await context.supabase.from("sports_public_announcements")
      .update({ image_path: path }).eq("id", id).eq("tenant_id", context.tenantId)
      .select("id,image_path").maybeSingle();
    if (updateError || !updated) return NextResponse.json({ error: "اتصال تصویر به خبر ناموفق بود." }, { status: 400, headers: noStore });
    if (announcement.image_path && announcement.image_path !== path) {
      await context.supabase.storage.from(BUCKET).remove([announcement.image_path]);
    }
    const { data: signed } = await context.supabase.storage.from(BUCKET).createSignedUrl(path, 300);
    return NextResponse.json({ image_url: signed?.signedUrl ?? null, message: "تصویر خبر ذخیره شد." }, { headers: noStore });
  }
  return NextResponse.json({ error: "عملیات تصویر پشتیبانی نمی‌شود." }, { status: 400, headers: noStore });
}

export async function DELETE(request: NextRequest) {
  const auth = await managerContext(request);
  if (auth.response) return auth.response;
  const context = auth.context!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof (body as Record<string, unknown>).announcement_id !== "string") {
    return NextResponse.json({ error: "شناسه خبر معتبر نیست." }, { status: 400, headers: noStore });
  }
  const id = (body as Record<string, string>).announcement_id;
  if (!UUID.test(id)) return NextResponse.json({ error: "شناسه خبر معتبر نیست." }, { status: 400, headers: noStore });
  const { data: announcement, error } = await context.supabase.from("sports_public_announcements")
    .select("id,image_path").eq("id", id).eq("tenant_id", context.tenantId).maybeSingle();
  if (error || !announcement) return NextResponse.json({ error: "خبر پیدا نشد." }, { status: 404, headers: noStore });
  const { error: updateError } = await context.supabase.from("sports_public_announcements")
    .update({ image_path: null }).eq("id", id).eq("tenant_id", context.tenantId);
  if (updateError) return NextResponse.json({ error: "حذف اتصال تصویر از خبر ناموفق بود." }, { status: 400, headers: noStore });
  if (announcement.image_path) {
    const { error: removeError } = await context.supabase.storage.from(BUCKET).remove([announcement.image_path]);
    if (removeError) return NextResponse.json({ message: "تصویر از خبر جدا شد؛ پاک‌سازی فایل نیازمند بررسی است." }, { status: 200, headers: noStore });
  }
  return NextResponse.json({ message: "تصویر خبر حذف شد؛ متن خبر حفظ شده است." }, { headers: noStore });
}
