import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const DEFAULT_APPEARANCE = { background_color: "#0B1730", background_image_path: null as string | null, background_overlay: 42 };

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند ظاهر سایت را تغییر دهد." }, { status: 403, headers: noStore });

  const { data, error } = await context.supabase.from("sports_tenant_public_appearance")
    .select("background_color,background_image_path,background_overlay")
    .eq("tenant_id", context.tenantId).maybeSingle();
  if (error) return NextResponse.json({ error: "تنظیمات ظاهر در دسترس نیست؛ ابتدا مهاجرت تنظیمات ظاهری باید در محیط آزمون اجرا شود." }, { status: 503, headers: noStore });
  return NextResponse.json({ appearance: data ?? DEFAULT_APPEARANCE }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند ظاهر سایت را تغییر دهد." }, { status: 403, headers: noStore });

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "درخواست تنظیمات معتبر نیست." }, { status: 400, headers: noStore });
  }

  const backgroundColor = typeof body.background_color === "string" ? body.background_color.trim() : "";
  const imagePath = body.background_image_path === null || body.background_image_path === "" ? null : body.background_image_path;
  const overlay = Number(body.background_overlay);
  if (!/^#[0-9a-f]{6}$/i.test(backgroundColor)) return NextResponse.json({ error: "کد رنگ پس‌زمینه معتبر نیست." }, { status: 400, headers: noStore });
  if (imagePath !== null && (typeof imagePath !== "string" || !new RegExp("^" + context.tenantId + "/[A-Za-z0-9._-]+\\.(jpg|jpeg|png|webp)$", "i").test(imagePath))) {
    return NextResponse.json({ error: "مسیر تصویر پس‌زمینه معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (!Number.isInteger(overlay) || overlay < (imagePath ? 35 : 0) || overlay > 90) return NextResponse.json({ error: imagePath ? "برای خوانایی متن، تیرگی تصویر باید بین ۳۵ تا ۹۰ باشد." : "میزان تیرگی باید بین صفر تا ۹۰ باشد." }, { status: 400, headers: noStore });

  const values = {
    tenant_id: context.tenantId,
    background_color: backgroundColor.toUpperCase(),
    background_image_path: imagePath,
    background_overlay: overlay,
    updated_by: context.user.id,
    updated_at: new Date().toISOString(),
  };
  const { data: existing, error: readError } = await context.supabase.from("sports_tenant_public_appearance")
    .select("id").eq("tenant_id", context.tenantId).maybeSingle();
  if (readError) return NextResponse.json({ error: "خواندن تنظیمات فعلی ناموفق بود؛ مهاجرت ظاهری را بررسی کنید." }, { status: 503, headers: noStore });

  const result = existing
    ? await context.supabase.from("sports_tenant_public_appearance").update(values).eq("tenant_id", context.tenantId)
      .select("background_color,background_image_path,background_overlay").single()
    : await context.supabase.from("sports_tenant_public_appearance").insert({ ...values, created_by: context.user.id })
      .select("background_color,background_image_path,background_overlay").single();

  if (result.error || !result.data) return NextResponse.json({ error: "ذخیره تنظیمات ظاهری انجام نشد." }, { status: 503, headers: noStore });
  return NextResponse.json({ appearance: result.data, saved: true }, { headers: noStore });
}
