import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "سازمان عمومی پیکربندی نشده است." }, { status: 503 });
  try {
    const supabase = await createSupabaseServerClient();
    const { data: tenant, error: tenantError } = await supabase
      .from("sports_tenants").select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
    if (tenantError || !tenant) return NextResponse.json({ error: "سازمان فعال پیدا نشد." }, { status: 503 });
    const { data, error } = await supabase.from("sports_event_media")
      .select("id,storage_path,caption,alt_text,created_at,event_id,sports_events!inner(title,event_date,location)")
      .eq("tenant_id", tenant.id).eq("is_public", true)
      .order("created_at", { ascending: false }).limit(60);
    if (error) return NextResponse.json({ error: "دریافت تصاویر رسمی ناموفق بود." }, { status: 503 });
    const items = await Promise.all((data ?? []).map(async (item) => {
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-event-gallery").createSignedUrl(item.storage_path, 1800);
      return {
        id: item.id, caption: item.caption, alt_text: item.alt_text,
        created_at: item.created_at, event_id: item.event_id,
        event: item.sports_events, image_url: signedError ? null : signed?.signedUrl ?? null,
      };
    }));
    return NextResponse.json({ items: items.filter(item => item.image_url) }, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
    });
  } catch {
    return NextResponse.json({ error: "گالری تصاویر فعلاً در دسترس نیست." }, { status: 503 });
  }
}
