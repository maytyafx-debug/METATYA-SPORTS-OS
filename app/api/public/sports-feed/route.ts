import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers });

  try {
    const supabase = await createSupabaseServerClient();
    const [feedV2Result, announcementResult, directoryResult, honorsResult] = await Promise.all([
      supabase.rpc("get_public_sports_feed_v2", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_announcements", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
    ]);
    if (announcementResult.error || directoryResult.error || honorsResult.error) {
      return NextResponse.json({ error: "دریافت محتوای رسمی درگاه ممکن نیست." }, { status: 503, headers });
    }
    const legacyFeed = feedV2Result.error
      ? await supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug })
      : null;
    if (feedV2Result.error && legacyFeed?.error) {
      return NextResponse.json({ error: "دریافت نتایج رسمی درگاه ممکن نیست." }, { status: 503, headers });
    }
    const rawItems = feedV2Result.error
      ? (legacyFeed?.data ?? []).map((item: Record<string, unknown>) => ({ ...item, event_id: null, member_name: null, photo_path: null, medal_type: Number(item.rank) === 1 ? "gold" : Number(item.rank) === 2 ? "silver" : Number(item.rank) === 3 ? "bronze" : null, category_label: null }))
      : (feedV2Result.data ?? []);
    let profileMedia: Map<string, string> = new Map();
    const profilePaths = rawItems.filter((item: { photo_path?: string | null }) => item.photo_path).map((item: { photo_path: string }) => item.photo_path);
    if (profilePaths.length) {
      try {
        const admin = createSupabaseAdminClient();
        const signed = await Promise.all(profilePaths.map(async (path: string) => {
          const { data } = await admin.storage.from("sports-athlete-profiles").createSignedUrl(path, 300);
          return [path, data?.signedUrl ?? ""] as const;
        }));
        profileMedia = new Map(signed);
      } catch {
        profileMedia = new Map();
      }
    }
    const items = rawItems.map((item: Record<string, unknown>) => {
      const { photo_path, ...safeItem } = item;
      return { ...safeItem, photo_url: typeof photo_path === "string" ? profileMedia.get(photo_path) || null : null };
    });
    const honors = await Promise.all((honorsResult.data ?? []).map(async (honor: { image_path?: string | null }) => {
      if (!honor.image_path) return { ...honor, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(honor.image_path, 3600);
      return { ...honor, image_url: signedError ? null : signed?.signedUrl ?? null };
    }));
    return NextResponse.json({
      items,
      announcements: announcementResult.data ?? [],
      directory: directoryResult.data ?? [],
      honors,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
