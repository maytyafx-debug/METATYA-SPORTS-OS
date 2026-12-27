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
    const publicHonorRows = (honorsResult.data ?? []) as Array<Record<string, unknown>>;
    const publicHonorIds = publicHonorRows.map((honor) => honor.id).filter((id): id is string => typeof id === "string");
    const publicHonorNames = new Map<string, string>();
    if (publicHonorIds.length) {
      try {
        const admin = createSupabaseAdminClient();
        const { data: tenant } = await admin.from("sports_tenants").select("id")
          .eq("slug", tenantSlug).eq("status", "active").maybeSingle();
        if (tenant?.id) {
          const { data: linkedHonors } = await admin.from("sports_honors")
            .select("id,member_id,consent_status,minor_subject,guardian_consent_confirmed")
            .eq("tenant_id", tenant.id).eq("is_public", true).in("id", publicHonorIds);
          const eligible = (linkedHonors ?? []).filter((honor) =>
            typeof honor.member_id === "string" && honor.consent_status === "approved" &&
            (!honor.minor_subject || honor.guardian_consent_confirmed));
          const memberIds = [...new Set(eligible.map((honor) => honor.member_id as string))];
          if (memberIds.length) {
            const { data: linkedMembers } = await admin.from("sports_members").select("id,full_name")
              .eq("tenant_id", tenant.id).in("id", memberIds);
            const names = new Map((linkedMembers ?? []).map((member) => [member.id, member.full_name]));
            for (const honor of eligible) {
              const name = names.get(honor.member_id as string);
              if (name) publicHonorNames.set(honor.id, name);
            }
          }
        }
      } catch {
        publicHonorNames.clear();
      }
    }
    const honors = await Promise.all(publicHonorRows.map(async (honor: Record<string, unknown>) => {
      const linkedName = typeof honor.id === "string" ? publicHonorNames.get(honor.id) ?? null : null;
      const imagePath = typeof honor.image_path === "string" ? honor.image_path : null;
      if (!imagePath) return { ...honor, member_name: linkedName, subject_name: linkedName ?? honor.subject_name, recipient_display: linkedName ?? honor.recipient_display, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-honors").createSignedUrl(imagePath, 3600);
      return { ...honor, member_name: linkedName, subject_name: linkedName ?? honor.subject_name, recipient_display: linkedName ?? honor.recipient_display, image_url: signedError ? null : signed?.signedUrl ?? null };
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
