import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { hasValidHallOfFameConsent, isTenantHallOfFameObjectPath, isValidHallOfFameDateOnly } from "@/lib/sports/hall-of-fame";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const MEDALS = new Set(["gold", "silver", "bronze"]);

function managerError(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export async function GET() {
  const tenantId = process.env.SPORTS_PUBLIC_TENANT_ID?.trim();
  if (!tenantId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
    return NextResponse.json({ error: "شناسه سازمان عمومی برای تالار افتخارات پیکربندی نشده است." }, { status: 503, headers: noStore });
  }
  try {
    // The public Hall of Fame reads only the canonical honors table.
    // RLS and column grants expose approved records and safe display fields only.
    const publicClient = createSupabasePublicClient();
    const { data, error } = await publicClient.from("sports_honors")
      .select("id,tenant_id,title,sport_type,image_path,description,recipient_display,medal_type,achievement_date,achievement_year")
      .eq("tenant_id", tenantId)
      .order("achievement_date", { ascending: false, nullsFirst: false })
      .order("achievement_year", { ascending: false })
      .limit(200);
    if (error) return NextResponse.json({ error: "تالار افتخارات هنوز به منبع داده متصل نیست." }, { status: 503, headers: noStore });

    const champions = await Promise.all((data ?? []).map(async (item) => {
      let imageUrl: string | null = null;
      if (item.image_path) {
        const { data: signed } = await publicClient.storage.from("sports-honors").createSignedUrl(item.image_path, 1800);
        imageUrl = signed?.signedUrl ?? null;
      }
      const date = item.achievement_date || String(item.achievement_year) + "-01-01";
      return {
        id: item.id,
        athlete_name: item.recipient_display || "قهرمان هیئت",
        display_title: item.title,
        discipline_name: item.sport_type || "رشته نامشخص",
        image_url: imageUrl,
        biography: item.description,
        medal_type: item.medal_type,
        achievement_date: date,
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
  const imagePattern = new RegExp("^" + context.tenantId + "/(?:[A-Za-z0-9-]+\\.(jpg|png|webp|avif)|hall-of-fame/[A-Za-z0-9-]+\\.(jpg|png|webp|avif))$", "i");
  const documentPattern = new RegExp("^" + context.tenantId + "/(?:[A-Za-z0-9-]+\\.(pdf|jpg|png)|hall-of-fame/[A-Za-z0-9-]+\\.(pdf|jpg|png))$", "i");

  if (athleteName.length < 2 || athleteName.length > 160 ||
      displayTitle.length < 2 || displayTitle.length > 200 ||
      disciplineName.length < 2 || disciplineName.length > 120 ||
      (biography !== null && biography.length > 3000) ||
      !/^\\d{4}-\\d{2}-\\d{2}$/.test(achievementDate) || !Number.isFinite(Date.parse(achievementDate)) ||
      (medalType !== null && !MEDALS.has(medalType)) ||
      !hasValidHallOfFameConsent(consentConfirmed, minorSubject, guardianConsentConfirmed) ||
      (imagePath !== null && !imagePattern.test(imagePath)) ||
      (documentPath !== null && !documentPattern.test(documentPath))) {
    return managerError(400, "اطلاعات قهرمان، رضایت یا مسیر فایل معتبر نیست.");
  }

  try {
    const { data, error } = await context.supabase.from("sports_honors").insert({
      tenant_id: context.tenantId,
      honor_type: medalType ? "medal" : "achievement",
      title: displayTitle.length < 3 ? "افتخار " + displayTitle : displayTitle,
      sport_type: disciplineName,
      achievement_year: Number(achievementDate.slice(0, 4)),
      achievement_date: achievementDate,
      description: biography,
      image_path: imagePath,
      document_path: documentPath,
      subject_name: athleteName,
      recipient_display: athleteName,
      medal_type: medalType,
      consent_status: "approved",
      minor_subject: minorSubject,
      guardian_consent_confirmed: minorSubject && guardianConsentConfirmed,
      is_public: false,
      created_by: context.user.id,
    }).select("id,title,is_public,achievement_date,medal_type").single();
    if (error) return managerError(503, "ثبت افتخار در مخزن یکپارچه انجام نشد.");
    return NextResponse.json({ champion: data }, { status: 201, headers: noStore });
  } catch {
    return managerError(503, "سرویس ثبت افتخار در دسترس نیست.");
  }
}
