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
      supabase.rpc("get_public_sports_announcements_full", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_directory", { p_tenant_slug: tenantSlug }),
      supabase.rpc("get_public_sports_honors", { p_tenant_slug: tenantSlug }),
    ]);
    const [legacyFeed, legacyAnnouncements] = await Promise.all([
      feedV2Result.error
        ? supabase.rpc("get_public_sports_feed", { p_tenant_slug: tenantSlug })
        : Promise.resolve(null),
      announcementResult.error
        ? supabase.rpc("get_public_sports_announcements", { p_tenant_slug: tenantSlug })
        : Promise.resolve(null),
    ]);
    if (feedV2Result.error && legacyFeed?.error) {
      return NextResponse.json({ error: "دریافت نتایج رسمی درگاه ممکن نیست." }, { status: 503, headers });
    }
    if (announcementResult.error && legacyAnnouncements?.error) {
      return NextResponse.json({ error: "دریافت اخبار و اطلاعیه‌های رسمی ممکن نیست." }, { status: 503, headers });
    }
    if (directoryResult.error || honorsResult.error) {
      return NextResponse.json({ error: "دریافت بخش‌های باشگاه‌ها یا تالار افتخارات ممکن نیست." }, { status: 503, headers });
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
    const announcementRows = (announcementResult.error
      ? (legacyAnnouncements?.data ?? [])
      : (announcementResult.data ?? [])) as Array<Record<string, unknown>>;
    let announcements = announcementRows.map((item) => ({ ...item, image_url: null as string | null }));
    const imageRows = announcementRows.filter((item) => typeof item.image_path === "string");
    if (imageRows.length) {
      try {
        const announcementAdmin = createSupabaseAdminClient();
        const signed = await Promise.all(imageRows.map(async (item) => {
          const path = item.image_path as string;
          const { data, error } = await announcementAdmin.storage.from("sports-announcement-images").createSignedUrl(path, 3600);
          return [item.id, error ? null : data?.signedUrl ?? null] as const;
        }));
        const imageUrls = new Map(signed);
        announcements = announcementRows.map((item) => ({
          ...item,
          image_url: typeof item.id === "string" ? imageUrls.get(item.id) ?? null : null,
        }));
      } catch {
        // Public text remains available if optional image signing is unavailable.
      }
    }
    const publicHonorRows = (honorsResult.data ?? []) as Array<Record<string, unknown>>;
    // The public honors RPC now returns canonical names and image paths only
    // when the matching signed honors-scope evidence is active.
    const honors = await Promise.all(publicHonorRows.map(async (honor: Record<string, unknown>) => {
      const imagePath = typeof honor.image_path === "string" ? honor.image_path : null;
      if (!imagePath) return { ...honor, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(imagePath, 3600);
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
