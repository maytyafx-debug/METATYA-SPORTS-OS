import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const noStore = { "Cache-Control": "private, no-store" };
const bucket = "sports-announcement-images";
const maxFileSize = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }
  if (!uuid.test(context.tenantId)) {
    return NextResponse.json(
      { error: "شناسه داخلی سازمان معتبر نیست؛ نام نمایشی سازمان نباید به‌جای UUID ارسال شود." },
      { status: 400, headers: noStore },
    );
  }
  if (!canManageMemberships(context.role)) {
    return NextResponse.json(
      { error: "فقط مدیر یا مالک سازمان اجازه بارگذاری تصویر را دارد." },
      { status: 403, headers: noStore },
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "فرم بارگذاری تصویر معتبر نیست." }, { status: 400, headers: noStore });
  }

  const announcementId = String(form.get("announcement_id") ?? "").trim();
  const fileValue = form.get("file");
  if (!uuid.test(announcementId) || !fileValue || typeof fileValue === "string") {
    return NextResponse.json({ error: "شناسه محتوا یا فایل تصویر معتبر نیست." }, { status: 400, headers: noStore });
  }

  const file = fileValue as File;
  if (!allowedTypes.has(file.type) || file.size <= 0 || file.size > maxFileSize) {
    return NextResponse.json(
      { error: "فرمت تصویر باید JPG، PNG، WebP یا AVIF و حجم آن حداکثر ۵ مگابایت باشد." },
      { status: 400, headers: noStore },
    );
  }

  const { data: announcement, error: lookupError } = await context.supabase
    .from("sports_public_announcements")
    .select("id")
    .eq("id", announcementId)
    .eq("tenant_id", context.tenantId)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json(
      { error: "بررسی دسترسی به محتوای انتخاب‌شده ناموفق بود. کد خطا: " + (lookupError.code || "UNKNOWN") },
      { status: 500, headers: noStore },
    );
  }
  if (!announcement) {
    return NextResponse.json({ error: "محتوا در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  }

  const extension = file.type === "image/png" ? "png"
    : file.type === "image/webp" ? "webp"
    : file.type === "image/avif" ? "avif" : "jpg";
  const imagePath = context.tenantId + "/" + announcementId + "/" + crypto.randomUUID() + "." + extension;

  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage.from(bucket).upload(
    imagePath,
    Buffer.from(await file.arrayBuffer()),
    { contentType: file.type, upsert: false },
  );

  if (uploadError) {
    return NextResponse.json(
      { error: "بارگذاری تصویر در مخزن انجام نشد: " + uploadError.message },
      { status: 502, headers: noStore },
    );
  }

  const { data: updated, error: updateError } = await context.supabase
    .from("sports_public_announcements")
    .update({ image_path: imagePath, updated_at: new Date().toISOString() })
    .eq("id", announcementId)
    .eq("tenant_id", context.tenantId)
    .select("id,image_path")
    .maybeSingle();

  if (updateError || !updated) {
    await admin.storage.from(bucket).remove([imagePath]).catch(() => undefined);
    return NextResponse.json(
      { error: updateError
        ? "فایل بارگذاری شد، اما پیوند تصویر به محتوا ثبت نشد. کد خطا: " + (updateError.code || "UNKNOWN")
        : "محتوا برای پیوند تصویر در سازمان فعال پیدا نشد." },
      { status: updateError ? 500 : 404, headers: noStore },
    );
  }

  return NextResponse.json({ image_path: updated.image_path }, { headers: noStore });
}
