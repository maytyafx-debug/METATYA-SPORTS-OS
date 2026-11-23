import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) {
    return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers: noStore });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug });
    if (error) {
      return NextResponse.json({ error: "دریافت محتوای رسمی درگاه ممکن نیست." }, { status: 503, headers: noStore });
    }
    return NextResponse.json({ items: data ?? [] }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers: noStore });
  }
}
