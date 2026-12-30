import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const batchSize = Math.max(1, Math.floor(concurrency));
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batch = items.slice(offset, offset + batchSize);
    results.push(...await Promise.all(batch.map(mapper)));
  }
  return results;
}

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers });

  try {
    const supabase = await createSupabaseServerClient();
    // Run the independent public RPCs in sequence to avoid a burst of
    // simultaneous PostgREST connections when the pool is already pressured.
    const feedV2Result = await supabase.rpc("get_public_sports_feed_v2", { p_tenant_slug: tenantSlug });
    const announcementResult = await supabase.rpc("get_public_sports_announcements_v2", { p_tenant_slug: tenantSlug });
    const directoryResult = await supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug });
    const honorsResult = await supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug });
    const canUseLegacyFeed = feedV2Result.error
      && ["PGRST202", "42883"].includes(feedV2Result.error.code ?? "");
    const legacyFeed = canUseLegacyFeed
      ? await supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug })
      : null;
    const feedUnavailable = Boolean(feedV2Result.error && (!canUseLegacyFeed || legacyFeed?.error));
    const rawItems = feedUnavailable
      ? []
      : feedV2Result.error
        ? (legacyFeed?.data ?? []).map((item: Record<string, unknown>) => ({ ...item, event_id: null, member_name: null, photo_path: null, medal_type: Number(item.rank) === 1 ? "gold" : Number(item.rank) === 2 ? "silver" : Number(item.rank) === 3 ? "bronze" : null, category_label: null }))
        : (feedV2Result.data ?? []);
    let profileMedia: Map<string, string> = new Map();
    const profilePaths: string[] = [...new Set<string>(rawItems
      .map((item: Record<string, unknown>) => item.photo_path)
      .filter((path: unknown): path is string => typeof path === "string" && path.length > 0))];
    if (profilePaths.length) {
      try {
        const admin = createSupabaseAdminClient();
        const signed = await mapWithConcurrency(profilePaths, 4, async (path: string) => {
          const { data } = await admin.storage.from("sports-athlete-profiles").createSignedUrl(path, 300);
          return [path, data?.signedUrl ?? ""] as const;
        });
        profileMedia = new Map(signed);
      } catch {
        profileMedia = new Map();
      }
    }
    let resultMedia: Map<string, string> = new Map();
    const publicResultIds = rawItems.filter((item: Record<string, unknown>) => item.item_type === "result")
      .map((item: Record<string, unknown>) => item.item_id).filter((id: unknown): id is string => typeof id === "string").filter((id: string, index: number, all: string[]) => all.indexOf(id) === index);
    if (publicResultIds.length) {
      try {
        const admin = createSupabaseAdminClient();
        const { data: tenant } = await admin.from("sports_tenants").select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
        if (tenant?.id) {
          const { data: resultRows } = await admin.from("sports_results").select("id,result_image_path")
            .eq("tenant_id", tenant.id).eq("is_public", true).eq("status", "active").in("id", publicResultIds);
          const paths = (resultRows ?? []).filter((row) => row.result_image_path).map((row) => ({ id: row.id, path: row.result_image_path as string }));
          const signed = await mapWithConcurrency(paths, 4, async (row) => {
            const { data } = await admin.storage.from("sports-result-images").createSignedUrl(row.path, 300);
            return [row.id, data?.signedUrl ?? ""] as const;
          });
          resultMedia = new Map(signed.filter((entry) => entry[1]));
        }
      } catch {
        resultMedia = new Map();
      }
    }
    const items = rawItems.map((item: Record<string, unknown>) => {
      const { photo_path, ...safeItem } = item;
      const resultImage = typeof item.item_id === "string" ? resultMedia.get(item.item_id) : null;
      const athletePhoto = typeof photo_path === "string" ? profileMedia.get(photo_path) || null : null;
      return { ...safeItem, photo_url: resultImage || athletePhoto, result_image_url: resultImage || null };
    });
    const announcementRows = announcementResult.error ? [] : announcementResult.data ?? [];
    let announcementMedia: Map<string, string> = new Map();
    const announcementPaths = announcementRows.filter((item: { image_path?: string | null }) => item.image_path).map((item: { id: string; image_path: string }) => ({ id: item.id, path: item.image_path }));
    if (announcementPaths.length) {
      try {
        const admin = createSupabaseAdminClient();
        const signed = await mapWithConcurrency(announcementPaths, 4, async (item: { id: string; path: string }) => {
          const { data } = await admin.storage.from("sports-announcement-images").createSignedUrl(item.path, 1800);
          return [item.id, data?.signedUrl ?? ""] as const;
        });
        announcementMedia = new Map(signed.filter((entry) => entry[1]));
      } catch { announcementMedia = new Map(); }
    }
    const announcements = announcementRows.map((item: Record<string, unknown>) => {
      const { image_path, ...safeItem } = item;
      return { ...safeItem, image_url: typeof image_path === "string" ? announcementMedia.get(String(item.id)) ?? null : null };
    });
    const honors = await mapWithConcurrency((honorsResult.error ? [] : honorsResult.data ?? []), 4, async (honor: { image_path?: string | null }) => {
      if (!honor.image_path) return { ...honor, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(honor.image_path, 3600);
      return { ...honor, image_url: signedError ? null : signed?.signedUrl ?? null };
    });
    return NextResponse.json({
      items,
      announcements,
      directory: directoryResult.error ? [] : directoryResult.data ?? [],
      honors,
      errors: {
        feed: feedUnavailable,
        announcements: Boolean(announcementResult.error),
        directory: Boolean(directoryResult.error),
        honors: Boolean(honorsResult.error),
      },
    }, { headers });
  } catch (error) {
    console.error("[public-sports-feed] request failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "سرویس محتوای عمومی موقتاً در دسترس نیست." }, { status: 503, headers });
  }
}
