import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { hasValidHallOfFameConsent, isValidHallOfFameDateOnly } from "@/lib/sports/hall-of-fame";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const MEDALS = new Set(["gold", "silver", "bronze"]);

function managerError(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

export async function GET() {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) {
    return NextResponse.json({ error: "شناسه عمومی سازمان برای تالار افتخارات پیکربندی نشده است." }, { status: 503, headers: noStore });
  }
  try {
    const publicClient = createSupabasePublicClient();
    const { data, error } = await publicClient.rpc("get_public_sports_honors_v2", {
      p_tenant_slug: tenantSlug,
    });
    if (error) return NextResponse.json({ error: "تالار افتخارات هنوز به منبع تأییدشده متصل نیست." }, { status: 503, headers: noStore });

    type HonorType = "championship" | "cup" | "medal" | "title" | "achievement";
    const rows = (data ?? []) as Array<{
      id: string;
      title: string;
      honor_type?: HonorType | null;
      competition_name?: string | null;
      sport_type: string | null;
      achievement_level?: string | null;
      description: string | null;
      image_path: string | null;
      recipient_display: string | null;
      team_name?: string | null;
      subject_kind?: "person" | "team" | null;
      medal_type: "gold" | "silver" | "bronze" | null;
      achievement_date: string | null;
      achievement_year: number;
    }>;

    // Each sports_honors row represents one achievement. A team achievement is
    // deliberately counted once, not once per linked team member.
    const champions = await Promise.all(rows.map(async (item) => {
      let imageUrl: string | null = null;
      if (item.image_path) {
        const { data: signed } = await publicClient.storage.from("sports-honors").createSignedUrl(item.image_path, 1800);
        imageUrl = signed?.signedUrl ?? null;
      }
      return {
        id: item.id,
        athlete_name: item.team_name || item.recipient_display || "قهرمان هیئت",
        display_title: item.title,
        discipline_name: item.sport_type || "رشته نامشخص",
        image_url: imageUrl,
        biography: item.description,
        medal_type: item.medal_type,
        honor_type: item.honor_type ?? null,
        competition_name: item.competition_name ?? null,
        achievement_level: item.achievement_level ?? null,
        achievement_year: item.achievement_year,
        subject_kind: item.subject_kind ?? "person",
        achievement_date: item.achievement_date || String(item.achievement_year) + "-01-01",
      };
    }));

    const medalCounts = {
      gold: champions.filter((item) => item.medal_type === "gold").length,
      silver: champions.filter((item) => item.medal_type === "silver").length,
      bronze: champions.filter((item) => item.medal_type === "bronze").length,
    };
    const countBy = <T,>(values: T[], keyOf: (value: T) => string) => {
      const counts = new Map<string, number>();
      for (const value of values) {
        const key = keyOf(value).trim();
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return Array.from(counts, ([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fa"));
    };
    const honorTypeCounts = countBy(
      champions.filter((item) => item.honor_type),
      (item) => item.honor_type as HonorType,
    );
    const sportCounts = countBy(champions, (item) => item.discipline_name);
    const yearCounts = countBy(champions, (item) => String(item.achievement_year))
      .map((item) => ({ year: Number(item.name), count: item.count }))
      .sort((a, b) => b.year - a.year);
    const totalMedals = medalCounts.gold + medalCounts.silver + medalCounts.bronze;
    const titleAndCupCount = champions.filter((item) =>
      item.honor_type === "championship" || item.honor_type === "cup" || item.honor_type === "title"
    ).length;

    return NextResponse.json({
      champions,
      medalCounts,
      recentHonors: champions.slice(0, 8),
      stats: {
        totalHonors: champions.length,
        totalMedals,
        titleAndCupCount,
        disciplineCount: sportCounts.filter((item) => item.name !== "رشته نامشخص").length,
        honorTypeCounts,
        sportCounts,
        yearCounts,
      },
    }, {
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
      !isValidHallOfFameDateOnly(achievementDate) ||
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
      title: displayTitle,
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
