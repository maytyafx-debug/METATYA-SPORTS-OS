import { NextRequest, NextResponse } from "next/server";
import { canReadSettings } from "@/lib/tenancy/permissions";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };

type Readiness = { configured: boolean; note: string };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canReadSettings(context.role)) return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند وضعیت تنظیمات را مشاهده کند." }, { status: 403, headers: noStore });

  const { data: tenant, error: tenantError } = await context.supabase.from("sports_tenants")
    .select("id,name,slug,status").eq("id", context.tenantId).maybeSingle();
  if (tenantError || !tenant) return NextResponse.json({ error: "اطلاعات سازمان فعال دریافت نشد." }, { status: 503, headers: noStore });

  const [organization, correspondence, assets, dues] = await Promise.all([
    context.supabase.from("sports_organization_units").select("id", { head: true, count: "exact" }).eq("tenant_id", context.tenantId),
    context.supabase.from("sports_correspondence_records").select("id", { head: true, count: "exact" }).eq("tenant_id", context.tenantId),
    context.supabase.from("sports_assets").select("id", { head: true, count: "exact" }).eq("tenant_id", context.tenantId),
    context.supabase.from("sports_dues_tariffs").select("id", { head: true, count: "exact" }).eq("tenant_id", context.tenantId),
  ]);
  const publicSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim() ?? "";
  const envConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()),
  );
  const readiness: Record<string, Readiness> = {
    auth_provider: { configured: envConfigured, note: envConfigured ? "پیکربندی عمومی احراز هویت وجود دارد؛ مقدار کلید نمایش داده نمی‌شود." : "نشانی و کلید عمومی Supabase هنوز کامل نیست." },
    public_portal_tenant: { configured: Boolean(publicSlug && publicSlug === tenant.slug), note: publicSlug === tenant.slug && publicSlug ? "شناسهٔ سازمان فعال با تنظیم عمومی برابر است." : "شناسهٔ رسمی سازمان برای درگاه عمومی تنظیم/تطبیق نشده است." },
    organization_units_schema: { configured: !organization.error, note: organization.error ? "مهاجرت محلی/دیتابیس برای ساختار واحدها هنوز اعمال یا قابل دسترس نیست." : `${organization.count ?? 0} واحد ثبت‌شده؛ هیچ داده‌ای به‌صورت seed اضافه نشده است.` },
    correspondence_schema: { configured: !correspondence.error, note: correspondence.error ? "مهاجرت محلی/دیتابیس برای دفتر مکاتبات هنوز اعمال یا قابل دسترس نیست." : `${correspondence.count ?? 0} پروندهٔ فراداده‌ای؛ پیوست و ارسال بیرونی پیکربندی نشده است.` },
    assets_schema: { configured: !assets.error, note: assets.error ? "مهاجرت محلی/دیتابیس برای فهرست اموال هنوز اعمال یا قابل دسترس نیست." : `${assets.count ?? 0} ردیف دارایی؛ فهرست واقعی هنوز از منبع رسمی وارد نشده است.` },
    dues_schema: { configured: !dues.error, note: dues.error ? "schema شهریه در دیتابیس فعال/قابل دسترس نیست." : `${dues.count ?? 0} تعرفه؛ این بخش وصول آنلاین یا حسابداری کامل نیست.` },
    online_payments: { configured: false, note: "درگاه پرداخت آنلاین پیاده‌سازی/پیکربندی نشده است." },
    outbound_messaging: { configured: false, note: "ارسال پیامک/پیام‌رسان بیرونی پیاده‌سازی/پیکربندی نشده است." },
    documents_storage: { configured: false, note: "این ماژول فقط فرادادهٔ مکاتبه نگه می‌دارد؛ بارگذاری فایل و مخزن خصوصی فعال نیست." },
  };
  return NextResponse.json({ tenant: { name: tenant.name, slug: tenant.slug, status: tenant.status, role: context.role }, readiness }, { headers: noStore });
}
