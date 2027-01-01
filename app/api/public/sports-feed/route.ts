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
    // Keep each public section independent: a missing or temporarily failing RPC
    // must not take the entire portal offline.
    const legacyAnnouncements = announcementResult.error
      ? await supabase.rpc("get_public_sports_announcements", { p_tenant_slug: tenantSlug })
      : null;
    const announcementRows = announcementResult.error
      ? (legacyAnnouncements?.error ? [] : legacyAnnouncements?.data ?? [])
      : announcementResult.data ?? [];
    const directoryRows = directoryResult.error ? [] : directoryResult.data ?? [];
    const honorRows = honorsResult.error ? [] : honorsResult.data ?? [];

    const legacyFeed = feedV2Result.error
      ? await supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug })
      : null;
    const rawItems = feedV2Result.error
      ? (legacyFeed?.error ? [] : (legacyFeed?.data ?? []).map((item: Record<string, unknown>) => ({ ...item, event_id: null, member_name: null, photo_path: null, medal_type: Number(item.rank) === 1 ? "gold" : Number(item.rank) === 2 ? "silver" : Number(item.rank) === 3 ? "bronze" : null, category_label: null })))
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
          const signed = await Promise.all(paths.map(async (row) => {
            const { data } = await admin.storage.from("sports-result-images").createSignedUrl(row.path, 300);
            return [row.id, data?.signedUrl ?? ""] as const;
          }));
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
    let announcementMedia: Map<string, string> = new Map();
    const announcementPaths = announcementRows.filter((item: { image_path?: string | null }) => item.image_path).map((item: { id: string; image_path: string }) => ({ id: item.id, path: item.image_path }));
    if (announcementPaths.length) {
      try {
        const admin = createSupabaseAdminClient();
        const signed = await Promise.all(announcementPaths.map(async (item: { id: string; path: string }) => {
          const { data } = await admin.storage.from("sports-announcement-images").createSignedUrl(item.path, 1800);
          return [item.id, data?.signedUrl ?? ""] as const;
        }));
        announcementMedia = new Map(signed.filter((entry) => entry[1]));
      } catch { announcementMedia = new Map(); }
    }
    const announcements = announcementRows.map((item: Record<string, unknown>) => {
      const { image_path, ...safeItem } = item;
      return { ...safeItem, image_url: typeof image_path === "string" ? announcementMedia.get(String(item.id)) ?? null : null };
    });
    let honors = honorRows.map((honor: Record<string, unknown>) => ({ ...honor, image_url: null as string | null }));
    const honorImageRows = honorRows.filter((honor: { image_path?: string | null }) => typeof honor.image_path === "string" && honor.image_path.length > 0);
    if (honorImageRows.length) {
      try {
        // sports-honors is a private bucket; anonymous/public clients cannot sign
        // its objects. Keep the service-role client on the server only.
        const admin = createSupabaseAdminClient();
        const signedHonors = await Promise.all(honorImageRows.map(async (honor: { id: string; image_path: string }) => {
          const { data, error } = await admin.storage.from("sports-honors").createSignedUrl(honor.image_path, 3600);
          return [honor.id, error ? null : data?.signedUrl ?? null] as const;
        }));
        const honorImageUrls = new Map(signedHonors);
        honors = honors.map((honor: Record<string, unknown>) => ({
          ...honor,
          image_url: typeof honor.id === "string" ? honorImageUrls.get(honor.id) ?? null : null,
        }));
      } catch {
        // Text-only honors remain available if private image signing is unavailable.
      }
    }
    return NextResponse.json({
      items,
      announcements,
      directory: directoryRows,
      honors,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
