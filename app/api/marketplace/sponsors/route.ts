import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "ابتدا وارد حساب شوید." }, { status: 401 });

  const { data, error } = await supabase
    .from("sports_market_sponsors")
    .select("id,organization_name,industry,city,verification_status")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "دریافت پروفایل اسپانسر ناموفق بود." }, { status: 500 });
  return NextResponse.json({ sponsor: data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "ابتدا وارد حساب شوید." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "اطلاعات اسپانسر معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const organizationName = typeof input.organization_name === "string" ? input.organization_name.trim() : "";
  const industry = typeof input.industry === "string" ? input.industry.trim() : null;
  const city = typeof input.city === "string" ? input.city.trim() : null;
  const website = typeof input.website_url === "string" ? input.website_url.trim() : null;
  if (organizationName.length < 2 || organizationName.length > 180 ||
      (industry && industry.length > 120) || (city && city.length > 120)) {
    return NextResponse.json({ error: "نام مجموعه و اطلاعات تکمیلی را بررسی کنید." }, { status: 400 });
  }
  if (website) {
    try {
      const parsed = new URL(website);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("protocol");
    } catch {
      return NextResponse.json({ error: "نشانی وب معتبر نیست." }, { status: 400 });
    }
  }

  const { data, error } = await supabase
    .from("sports_market_sponsors")
    .upsert({
      user_id: user.id,
      organization_name: organizationName,
      industry,
      city,
      website_url: website,
      verification_status: "pending",
    }, { onConflict: "user_id" })
    .select("id,organization_name,industry,city,verification_status")
    .single();

  if (error) return NextResponse.json({ error: "ثبت اطلاعات اسپانسر ناموفق بود." }, { status: 400 });
  return NextResponse.json({ sponsor: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
