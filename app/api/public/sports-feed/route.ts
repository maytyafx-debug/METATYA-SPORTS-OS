import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

export async function GET() {
  // This deployment is the Ilam federation portal. Keep the shared env override,
  // but do not blank every public content section when Netlify lacks this optional variable.
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim() || "ilam-shooting";

  try {
    const supabase = await createSupabaseServerClient();
    const [feedV2Result, announcementResult, directoryResult, honorsResult] = await Promise.all([
      supabase.rpc("get_public_sports_feed_v2", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_announcements_v3", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
    ]);
    if (directoryResult.error || honorsResult.error) {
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
    let announcementRows: Array<Record<string, unknown>> = (announcementResult.data ?? []) as Array<Record<string, unknown>>;
    if (announcementResult.error) {
      // Keep the public portal usable while the newest RPC migration is awaiting application.
      // Prefer a tenant-scoped table read so the full body and private image path remain available.
      try {
        const admin = createSupabaseAdminClient();
        const { data: tenant } = await admin.from("sports_tenants")
          .select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
        if (tenant?.id) {
          const now = new Date().toISOString();
          const { data, error } = await admin.from("sports_public_announcements")
            .select("id,title,summary,body,category,starts_at,published_at,image_path")
            .eq("tenant_id", tenant.id).eq("is_public", true).not("published_at", "is", null)
            .or(`starts_at.is.null,starts_at.lte.${now}`)
            .or(`expires_at.is.null,expires_at.gt.${now}`)
            .order("published_at", { ascending: false }).limit(50);
          if (!error && data) announcementRows = data as Array<Record<string, unknown>>;
          else {
            const legacyAnnouncements = await supabase.rpc("get_public_sports_announcements_v2", { p_tenant_slug: tenantSlug });
            announcementRows = (legacyAnnouncements.data ?? []) as Array<Record<string, unknown>>;
          }
        }
      } catch {
        const legacyAnnouncements = await supabase.rpc("get_public_sports_announcements_v2", { p_tenant_slug: tenantSlug });
        announcementRows = (legacyAnnouncements.data ?? []) as Array<Record<string, unknown>>;
      }
    }
    // Public news feed is intentionally lightweight: return only the latest ten items
    // and prepare image URLs for the first three cards. Older stories load on demand.
    announcementRows = announcementRows.slice(0, 10);
    let announcementMedia: Map<string, string> = new Map();
    const announcementPaths = announcementRows
      .filter((item): item is Record<string, unknown> & { id: string; image_path: string } =>
        typeof item.id === "string" && typeof item.image_path === "string")
      .slice(0, 3)
      .map((item) => ({ id: item.id, path: item.image_path }));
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
    const honors = await Promise.all((honorsResult.data ?? []).map(async (honor: { image_path?: string | null }) => {
      if (!honor.image_path) return { ...honor, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(honor.image_path, 3600);
      return { ...honor, image_url: signedError ? null : signed?.signedUrl ?? null };
    }));
    return NextResponse.json({
      items,
      announcements,
      directory: directoryResult.data ?? [],
      honors,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس محتوای عمومی پیکربندی نشده است." }, { status: 503, headers });
  }
}
