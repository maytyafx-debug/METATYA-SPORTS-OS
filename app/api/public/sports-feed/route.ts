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
      supabase.rpc("get_public_sports_announcements_v2", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
    ]);
    const feedErrorCode = feedV2Result.error?.code;
    const legacyFallbackAllowed = feedV2Result.error && (feedErrorCode === "PGRST202" || feedErrorCode === "42883");
    const legacyFeed = legacyFallbackAllowed
      ? await supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug })
      : null;
    const feedUnavailable = Boolean(feedV2Result.error && (!legacyFallbackAllowed || legacyFeed?.error));
    const rawItems = feedUnavailable
      ? []
      : legacyFallbackAllowed
        ? (legacyFeed?.data ?? []).map((item: Record<string, unknown>) => ({ ...item, event_id: null, member_name: null, photo_path: null, medal_type: Number(item.rank) === 1 ? "gold" : Number(item.rank) === 2 ? "silver" : Number(item.rank) === 3 ? "bronze" : null, category_label: null }))
        : (feedV2Result.data ?? []);
    let profileMedia: Map<string, string> = new Map();
    const profilePaths = [...new Set(rawItems.filter((item: { photo_path?: string | null }) => item.photo_path).map((item: { photo_path: string }) => item.photo_path))];
    if (profilePaths.length) {
      try {
        const admin = createSupabaseAdminClient();
        const { data: signedRows, error: signedError } = await admin.storage.from("sports-athlete-profiles").createSignedUrls(profilePaths, 300);
        if (!signedError) {
          for (const row of signedRows ?? []) if (row.signedUrl) profileMedia.set(row.path, row.signedUrl);
        }
      } catch {
        profileMedia = new Map();
      }
    }
    let resultMedia: Map<string, string> = new Map();
    const publicResultIds = rawItems.filter((item: Record<string, unknown>) => item.item_type === "result")
      .map((item: Record<string, unknown>) => item.item_id).filter((id: unknown): id is string => typeof id === "string");
    if (publicResultIds.length) {
      try {
        const admin = createSupabaseAdminClient();
        const { data: tenant } = await admin.from("sports_tenants").select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
        if (tenant?.id) {
          const { data: resultRows } = await admin.from("sports_results").select("id,result_image_path")
            .eq("tenant_id", tenant.id).eq("is_public", true).eq("status", "active").in("id", publicResultIds);
          const paths = (resultRows ?? []).filter((row) => row.result_image_path).map((row) => ({ id: row.id, path: row.result_image_path as string }));
          const uniquePaths = [...new Set(paths.map((row) => row.path))];
          if (uniquePaths.length) {
            const { data: signedRows, error: signedError } = await admin.storage.from("sports-result-images").createSignedUrls(uniquePaths, 300);
            if (!signedError) {
              const signedByPath = new Map<string, string>();
              for (const row of signedRows ?? []) if (row.signedUrl) signedByPath.set(row.path, row.signedUrl);
              for (const row of paths) {
                const signedUrl = signedByPath.get(row.path);
                if (signedUrl) resultMedia.set(row.id, signedUrl);
              }
            }
          }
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
        const uniquePaths = [...new Set(announcementPaths.map((item: { path: string }) => item.path))];
        const { data: signedRows, error: signedError } = await admin.storage.from("sports-announcement-images").createSignedUrls(uniquePaths, 1800);
        if (!signedError) {
          const signedByPath = new Map<string, string>();
          for (const row of signedRows ?? []) if (row.signedUrl) signedByPath.set(row.path, row.signedUrl);
          for (const item of announcementPaths) {
            const signedUrl = signedByPath.get(item.path);
            if (signedUrl) announcementMedia.set(item.id, signedUrl);
          }
        }
      } catch { announcementMedia = new Map(); }
    }
    const announcements = announcementRows.map((item: Record<string, unknown>) => {
      const { image_path, ...safeItem } = item;
      return { ...safeItem, image_url: typeof image_path === "string" ? announcementMedia.get(String(item.id)) ?? null : null };
    });
    const honorRows = honorsResult.error ? [] : honorsResult.data ?? [];
    const honorPaths = [...new Set(honorRows.filter((honor: { image_path?: string | null }) => honor.image_path).map((honor: { image_path: string }) => honor.image_path))];
    const honorMedia = new Map<string, string>();
    if (honorPaths.length) {
      try {
        const { data: signedRows, error: signedError } = await supabase.storage.from("sports-honors").createSignedUrls(honorPaths, 3600);
        if (!signedError) {
          for (const row of signedRows ?? []) if (row.signedUrl) honorMedia.set(row.path, row.signedUrl);
        }
      } catch {
        // Keep the rest of the public feed available when image signing is degraded.
      }
    }
    const honors = honorRows.map((honor: { image_path?: string | null }) => ({
      ...honor,
      image_url: honor.image_path ? honorMedia.get(honor.image_path) ?? null : null,
    }));
    const unavailableSections = [
      ...(feedUnavailable ? ["results-and-events"] : []),
      ...(announcementResult.error ? ["announcements"] : []),
      ...(directoryResult.error ? ["directory"] : []),
      ...(honorsResult.error ? ["honors"] : []),
    ];
    if (unavailableSections.length === 4) {
      return NextResponse.json({ error: "سرویس‌های محتوای عمومی موقتاً پاسخ‌گو نیستند.", unavailable_sections: unavailableSections }, { status: 503, headers });
    }
    return NextResponse.json({
      items,
      announcements,
      directory: directoryResult.error ? [] : directoryResult.data ?? [],
      honors,
      degraded: unavailableSections.length > 0,
      unavailable_sections: unavailableSections,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
