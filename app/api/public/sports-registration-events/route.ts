import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers: { "Cache-Control": "no-store" } });

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_public_sports_registration_events", { p_tenant_slug: tenantSlug });
    if (error) return NextResponse.json({ error: "دریافت فهرست ثبت‌نام مسابقات ممکن نیست." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ events: data ?? [] }, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
  } catch {
    return NextResponse.json({ error: "سرویس ثبت‌نام مسابقات پیکربندی نشده است." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
