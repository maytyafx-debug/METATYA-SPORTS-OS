import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مشاهده پرونده‌ها را دارد." }, { status: 403, headers: noStore });
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("sports_hall_of_fame")
      .select("id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,achievement_date,consent_status,minor_subject,guardian_consent_confirmed,created_at")
      .eq("tenant_id", context.tenantId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return NextResponse.json({ error: "جدول تالار افتخارات هنوز در دیتابیس فعال نشده است." }, { status: 503, headers: noStore });
    return NextResponse.json({ champions: data ?? [] }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "دریافت پرونده‌ها ممکن نشد." }, { status: 503, headers: noStore });
  }
}
