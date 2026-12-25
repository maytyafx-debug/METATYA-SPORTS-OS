import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Public feed data is tenant-scoped and must not be served from a stale shared edge cache.
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers });

  try {
    const supabase = await createSupabaseServerClient();
    const [feedResult, announcementResult, directoryResult, honorsResult] = await Promise.all([
      supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_announcements", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
    ]);
    if (feedResult.error || announcementResult.error || directoryResult.error || honorsResult.error) {
      return NextResponse.json({ error: "دریافت محتوای رسمی درگاه ممکن نیست." }, { status: 503, headers });
    }
    // Board members are loaded separately so a missing migration never breaks the rest of the feed.
    let board: unknown = [];
    try {
      const { data, error } = await supabase.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug });
      board = error ? [] : data ?? [];
    } catch {
      board = [];
    }
    const honors = await Promise.all((honorsResult.data ?? []).map(async (honor: { image_path?: string | null }) => {
      if (!honor.image_path) return { ...honor, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(honor.image_path, 3600);
      return { ...honor, image_url: signedError ? null : signed?.signedUrl ?? null };
    }));
    return NextResponse.json({
      items: feedResult.data ?? [],
      announcements: announcementResult.data ?? [],
      directory: directoryResult.data ?? [],
      honors,
      board,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
