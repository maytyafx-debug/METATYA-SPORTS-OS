import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasMarketplaceCapability, resolveMarketplaceRoles } from "@/lib/marketplace/permissions";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "ابتدا وارد حساب شوید." }, { status: 401 });

  const { data, error } = await supabase
    .from("sports_market_contracts")
    .select("id,athlete_id,sponsor_id,status,proposal_title,proposed_amount,currency,commission_status,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: "دریافت درخواست‌ها ناموفق بود." }, { status: 500 });
  return NextResponse.json({ contracts: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "برای درخواست اسپانسری وارد حساب شوید." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "اطلاعات درخواست معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const athleteId = typeof input.athlete_id === "string" ? input.athlete_id : "";
  const title = typeof input.proposal_title === "string" ? input.proposal_title.trim() : "";
  const details = typeof input.proposal_details === "string" ? input.proposal_details.trim() : null;
  const amount = input.proposed_amount == null || input.proposed_amount === "" ? null : Number(input.proposed_amount);

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(athleteId) ||
      title.length < 2 || title.length > 180 ||
      (details && details.length > 3000) ||
      (amount !== null && (!Number.isFinite(amount) || amount < 0))) {
    return NextResponse.json({ error: "جزئیات پیشنهاد را بررسی کنید." }, { status: 400 });
  }

  const { data: athlete, error: athleteError } = await supabase
    .from("sports_market_athletes")
    .select("id,user_id,age_band,profile_status,profile_visibility,verification_status")
    .eq("id", athleteId)
    .maybeSingle();
  if (athleteError || !athlete || athlete.age_band === "under_18" || athlete.profile_status !== "published" || athlete.profile_visibility !== "public" || athlete.verification_status !== "verified") {
    return NextResponse.json({ error: "این پروفایل برای دریافت درخواست اسپانسری واجد شرایط نیست." }, { status: 404 });
  }

  const roles = await resolveMarketplaceRoles(supabase, user.id);
  if (!roles.some(role => hasMarketplaceCapability(role, "marketplace:sponsorship:request"))) {
    return NextResponse.json({ error: "نقش اسپانسر تأییدشده برای این حساب فعال نیست." }, { status: 403 });
  }

  const { data: sponsor, error: sponsorError } = await supabase
    .from("sports_market_sponsors")
    .select("id,verification_status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (sponsorError || !sponsor || sponsor.verification_status !== "verified") {
    return NextResponse.json({ error: "برای ارسال درخواست، ابتدا پروفایل اسپانسر باید توسط متاتیا تأیید شود." }, { status: 403 });
  }

  const { data, error } = await supabase
    .from("sports_market_contracts")
    .insert({
      athlete_id: athleteId,
      athlete_user_id: athlete.user_id,
      sponsor_id: sponsor.id,
      sponsor_user_id: user.id,
      created_by: user.id,
      status: "requested",
      proposal_title: title,
      proposal_details: details,
      proposed_amount: amount,
      commission_rate: null,
      commission_amount: null,
      commission_status: "not_calculated",
    })
    .select("id,athlete_id,sponsor_id,status,proposal_title,created_at")
    .single();

  if (error) return NextResponse.json({ error: "ارسال درخواست اسپانسری ناموفق بود." }, { status: 400 });
  return NextResponse.json({ contract: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
