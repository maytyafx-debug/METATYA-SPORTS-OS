import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasValidHallOfFameConsent, isTenantHallOfFameObjectPath, isValidHallOfFameDateOnly } from "@/lib/sports/hall-of-fame";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const MEDALS = new Set(["gold", "silver", "bronze"]);

function managerError(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export async function GET() {
  const publicTenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!publicTenantSlug) {
    return NextResponse.json({ error: "سازمان عمومی برای تالار افتخارات پیکربندی نشده است." }, { status: 503, headers: noStore });
  }
  try {
    // The table intentionally denies direct SELECT to anon/authenticated browser roles.
    // Public output is filtered here on the server with the service-role client.
    const admin = createSupabaseAdminClient();
    const { data: tenant, error: tenantError } = await admin.from("sports_tenants")
      .select("id")
      .eq("slug", publicTenantSlug)
      .eq("status", "active")
      .maybeSingle();
    if (tenantError || !tenant) {
      return NextResponse.json({ error: "سازمان عمومی فعال برای تالار افتخارات پیدا نشد." }, { status: 503, headers: noStore });
    }
    const { data, error } = await admin.from("sports_hall_of_fame")
      .select("id,tenant_id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,achievement_date,created_at")
      .eq("tenant_id", tenant.id)
      .eq("status", "approved")
      .eq("consent_status", "approved")
      .or("minor_subject.eq.false,guardian_consent_confirmed.eq.true")
      .order("achievement_date", { ascending: false })
      .limit(200);
    if (error) {
      return NextResponse.json({ error: "تالار افتخارات هنوز به منبع داده متصل نیست." }, { status: 503, headers: noStore });
    }

    const champions = await Promise.all((data ?? []).map(async (item) => {
      let imageUrl: string | null = null;
      if (item.image_url) {
        if (/^https:\/\//i.test(item.image_url)) {
          imageUrl = item.image_url;
        } else {
          const { data: signed } = await admin.storage.from("sports-honors").createSignedUrl(item.image_url, 1800);
          imageUrl = signed?.signedUrl ?? null;
        }
      }
      return {
        id: item.id,
        athlete_name: item.athlete_name,
        display_title: item.display_title,
        discipline_name: item.discipline_name,
        image_url: imageUrl,
        biography: item.biography,
        medal_type: item.medal_type,
        achievement_date: item.achievement_date,
      };
    }));

    const medalCounts = {
      gold: champions.filter((item) => item.medal_type === "gold").length,
      silver: champions.filter((item) => item.medal_type === "silver").length,
      bronze: champions.filter((item) => item.medal_type === "bronze").length,
    };
    return NextResponse.json({ champions, medalCounts, recentHonors: champions.slice(0, 8) }, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch {
    return NextResponse.json({ error: "دریافت اطلاعات تالار افتخارات ممکن نشد." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return managerError(context.status, context.error);
  if (!canManageMemberships(context.role)) return managerError(403, "فقط مدیر یا مالک سازمان می‌تواند افتخار ثبت کند.");

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return managerError(400, "ساختار اطلاعات معتبر نیست.");
  const input = body as Record<string, unknown>;
  const athleteName = typeof input.athlete_name === "string" ? input.athlete_name.trim() : "";
  const displayTitle = typeof input.display_title === "string" ? input.display_title.trim() : "";
  const disciplineName = typeof input.discipline_name === "string" ? input.discipline_name.trim() : "";
  const biography = typeof input.biography === "string" ? input.biography.trim() : null;
  const achievementDate = typeof input.achievement_date === "string" ? input.achievement_date : "";
  const medalType = input.medal_type == null || input.medal_type === "" ? null : String(input.medal_type);
  const imagePath = input.image_url == null || input.image_url === "" ? null : String(input.image_url);
  const documentPath = input.document_url == null || input.document_url === "" ? null : String(input.document_url);
  const consentConfirmed = input.consent_confirmed === true;
  const minorSubject = input.minor_subject === true;
  const guardianConsentConfirmed = input.guardian_consent_confirmed === true;


  if (athleteName.length < 2 || athleteName.length > 160 ||
      displayTitle.length < 2 || displayTitle.length > 200 ||
      disciplineName.length < 2 || disciplineName.length > 120 ||
      (biography !== null && biography.length > 2000) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(achievementDate) ||
      !isValidHallOfFameDateOnly(achievementDate) ||
      (medalType !== null && !MEDALS.has(medalType)) ||
      !hasValidHallOfFameConsent(consentConfirmed, minorSubject, guardianConsentConfirmed) ||
      !isTenantHallOfFameObjectPath(imagePath, context.tenantId) ||
      !isTenantHallOfFameObjectPath(documentPath, context.tenantId)) {
    return managerError(400, "اطلاعات قهرمان یا مسیر فایل معتبر نیست.");
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("sports_hall_of_fame").insert({
      tenant_id: context.tenantId,
      athlete_name: athleteName,
      display_title: displayTitle,
      discipline_name: disciplineName,
      image_url: imagePath,
      biography,
      medal_type: medalType,
      achievement_date: achievementDate,
      document_url: documentPath,
      consent_status: "approved",
      minor_subject: minorSubject,
      guardian_consent_confirmed: minorSubject && guardianConsentConfirmed,
      status: "pending",
      created_by: context.user.id,
    }).select("id,athlete_name,display_title,status,created_at").single();
    if (error) return managerError(503, "ثبت افتخار انجام نشد؛ ساختار داده هنوز فعال نشده است.");
    return NextResponse.json({ champion: data }, { status: 201, headers: noStore });
  } catch {
    return managerError(503, "سرویس ثبت افتخار در دسترس نیست.");
  }
}
