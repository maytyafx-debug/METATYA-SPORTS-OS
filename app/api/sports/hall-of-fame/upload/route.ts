import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { hasExpectedHallOfFameFileSignature } from "@/lib/sports/hall-of-fame-upload";


export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "application/pdf": "pdf",
};

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه بارگذاری دارد." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind");
  if (!(file instanceof File) || (kind !== "image" && kind !== "document")) {
    return NextResponse.json({ error: "فایل یا نوع مدرک معتبر نیست." }, { status: 400 });
  }
  const extension = TYPES[file.type];
  if (!extension || (kind === "image" && file.type === "application/pdf") ||
      (kind === "document" && !["application/pdf", "image/jpeg", "image/png"].includes(file.type))) {
    return NextResponse.json({ error: "قالب فایل پشتیبانی نمی‌شود." }, { status: 415 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "حجم فایل باید حداکثر ۸ مگابایت باشد." }, { status: 413 });
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasExpectedHallOfFameFileSignature(bytes, file.type)) {
      return NextResponse.json({ error: "محتوای فایل با قالب اعلام‌شده مطابقت ندارد." }, { status: 415 });
    }
    const admin = context.supabase;
    const path = context.tenantId + "/hall-of-fame/" + crypto.randomUUID() + "." + extension;
    const { error } = await admin.storage.from("sports-honors").upload(path, bytes, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) return NextResponse.json({ error: "بارگذاری فایل انجام نشد؛ مخزن اسناد باید بررسی شود." }, { status: 503 });
    return NextResponse.json({ path }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "سرویس بارگذاری فایل در دسترس نیست." }, { status: 503 });
  }
}
