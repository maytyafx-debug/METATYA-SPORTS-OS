import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) {
    return NextResponse.json({ error: "درگاه عمومی به سازمان ورزشی متصل نشده است." }, { status: 503, headers: noStore });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_public_sports_member_directory", {
      p_tenant_slug: tenantSlug,
    });
    if (error) {
      return NextResponse.json({ error: "دریافت دایرکتوری عمومی ورزشکاران ممکن نیست." }, { status: 503, headers: noStore });
    }

    const members = (data ?? []).map((member: { display_name: string; sport_type: string | null }) => ({
      display_name: member.display_name,
      sport_type: member.sport_type,
    }));
    return NextResponse.json({ members }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "سرویس دایرکتوری عمومی در دسترس نیست." }, { status: 503, headers: noStore });
  }
}
