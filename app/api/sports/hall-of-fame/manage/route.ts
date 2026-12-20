import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مشاهده پرونده‌ها را دارد." }, { status: 403, headers: noStore });
  try {
    const { data, error } = await context.supabase.from("sports_honors")
      .select("id,subject_name,recipient_display,title,sport_type,image_path,description,is_public,medal_type,achievement_date,achievement_year,consent_status,minor_subject,guardian_consent_confirmed,created_at")
      .eq("tenant_id", context.tenantId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return NextResponse.json({ error: "دریافت پرونده‌های یکپارچه افتخارات ناموفق بود." }, { status: 503, headers: noStore });
    const champions = (data ?? []).map((item) => ({
      id: item.id,
      athlete_name: item.subject_name || item.recipient_display || "نام ثبت‌نشده",
      display_title: item.title,
      discipline_name: item.sport_type || "رشته نامشخص",
      image_url: item.image_path,
      biography: item.description,
      status: item.is_public ? "approved" : "pending",
      medal_type: item.medal_type,
      achievement_date: item.achievement_date || String(item.achievement_year) + "-01-01",
      consent_status: item.consent_status,
      minor_subject: item.minor_subject,
      guardian_consent_confirmed: item.guardian_consent_confirmed,
    }));
    return NextResponse.json({ champions }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "دریافت پرونده‌ها ممکن نشد." }, { status: 503, headers: noStore });
  }
}
