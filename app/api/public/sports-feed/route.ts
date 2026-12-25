import { NextResponse } from "next/server";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) {
    return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers });
  }

  try {
    const supabase = createSupabasePublicClient();
    const results = await Promise.allSettled([
      supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_announcements", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug }),
    ]);

    const readResult = <T,>(result: PromiseSettledResult<{ data: T | null; error: unknown }>): T | null => {
      if (result.status !== "fulfilled" || result.value.error) return null;
      return result.value.data ?? null;
    };
    const feedData = readResult(results[0]) ?? [];
    const announcementData = readResult(results[1]) ?? [];
    const directoryData = readResult(results[2]) ?? [];
    const honorsData = readResult(results[3]) ?? [];
    const boardData = readResult(results[4]) ?? [];
    const warnings = {
      items: feedData === null,
      announcements: announcementData === null,
      directory: directoryData === null,
      honors: honorsData === null,
      board: boardData === null,
    };

    if (warnings.items && warnings.announcements && warnings.directory && warnings.honors) {
      return NextResponse.json({ error: "دریافت محتوای رسمی درگاه ممکن نیست.", warnings }, { status: 503, headers });
    }

    const honors = await Promise.all((honorsData ?? []).map(async (honor: { image_path?: string | null }) => {
      if (!honor.image_path) return { ...honor, image_url: null };
      try {
        const { data: signed, error: signedError } = await supabase.storage
          .from("sports-honors").createSignedUrl(honor.image_path, 3600);
        return { ...honor, image_url: signedError ? null : signed?.signedUrl ?? null };
      } catch {
        return { ...honor, image_url: null };
      }
    }));

    return NextResponse.json({
      items: feedData ?? [],
      announcements: announcementData ?? [],
      directory: directoryData ?? [],
      honors,
      board: boardData ?? [],
      warnings,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
