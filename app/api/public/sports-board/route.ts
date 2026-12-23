import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) {
    return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug });
    if (error) return NextResponse.json({ error: "دریافت فهرست هیئت‌رئیسه ممکن نیست." }, { status: 503, headers });

    const members = await Promise.all((data ?? []).map(async (member: {
      member_id: string; full_name: string; position_title: string; start_date: string;
      profile_photo_path: string | null;
    }) => {
      const { profile_photo_path, ...publicMember } = member;
      if (!profile_photo_path) return { ...publicMember, image_url: null };
      const { data: signed, error: signedError } = await supabase.storage
        .from("sports-member-profiles").createSignedUrl(profile_photo_path, 3600);
      return { ...publicMember, image_url: signedError ? null : signed?.signedUrl ?? null };
    }));

    return NextResponse.json({ members }, { headers });
  } catch {
    return NextResponse.json({ error: "سرویس فهرست هیئت‌رئیسه پیکربندی نشده است." }, { status: 503, headers });
  }
}
