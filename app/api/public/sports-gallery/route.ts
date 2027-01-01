import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "سازمان عمومی پیکربندی نشده است." }, { status: 503 });
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_public_sports_event_gallery", { p_tenant_slug: tenantSlug });
    if (error) return NextResponse.json({ error: "دریافت تصاویر رسمی ناموفق بود." }, { status: 503 });
    // The gallery bucket is private. Sign its approved public objects with the
    // server-only service role; the anonymous SSR client cannot sign private files.
    const admin = createSupabaseAdminClient();
    const items = await Promise.all((data ?? []).map(async (item: {
      id: string; event_id: string; storage_path: string; caption: string | null;
      alt_text: string; created_at: string; event_title: string;
      event_date: string; event_location: string | null;
    }) => {
      const { data: signed, error: signedError } = await admin.storage
        .from("sports-event-gallery").createSignedUrl(item.storage_path, 1800);
      return {
        id: item.id, caption: item.caption, alt_text: item.alt_text,
        created_at: item.created_at, event_id: item.event_id,
        event: { title: item.event_title, event_date: item.event_date, location: item.event_location },
        image_url: signedError ? null : signed?.signedUrl ?? null,
      };
    }));
    return NextResponse.json({ items: items.filter(item => item.image_url) }, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
    });
  } catch {
    return NextResponse.json({ error: "گالری تصاویر فعلاً در دسترس نیست." }, { status: 503 });
  }
}
