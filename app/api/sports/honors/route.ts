import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { resolveSportCatalogueSelection } from "@/lib/sports/catalogue";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { isValidHallOfFameDateOnly } from "@/lib/sports/hall-of-fame";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const types = new Set(["championship", "cup", "medal", "title", "achievement"]);
const levels = new Set(["local", "provincial", "national", "international"]);
async function manager(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مدیریت ویترین افتخارات را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase.from("sports_honors")
    .select("id,honor_type,title,competition_name,sport_type,sport_catalogue_id,achievement_year,achievement_level,description,image_path,subject_name,recipient_display,consent_status,minor_subject,guardian_consent_confirmed,is_public,published_at,created_at,achievement_date,medal_type,document_path,legacy_hall_of_fame_id")
    .eq("tenant_id", result.context.tenantId).order("achievement_year", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: "دریافت افتخارات ناموفق بود." }, { status: 500, headers: noStore });
  const honors = await Promise.all((data ?? []).map(async (honor) => {
    const [imageResult, documentResult] = await Promise.all([
      honor.image_path
        ? result.context!.supabase.storage.from("sports-honors").createSignedUrl(honor.image_path, 3600)
        : Promise.resolve({ data: null, error: null }),
      honor.document_path
        ? result.context!.supabase.storage.from("sports-honors").createSignedUrl(honor.document_path, 3600)
        : Promise.resolve({ data: null, error: null }),
    ]);
    return {
      ...honor,
      image_preview_url: imageResult.error ? null : imageResult.data?.signedUrl ?? null,
      document_preview_url: documentResult.error ? null : documentResult.data?.signedUrl ?? null,
    };
  }));
  return NextResponse.json({ honors }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const honorType = typeof input.honor_type === "string" ? input.honor_type : "";
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const year = Number(input.achievement_year);
  const imagePath = input.image_path == null || input.image_path === "" ? null : String(input.image_path).trim();
  const documentPath = input.document_path == null || input.document_path === "" ? null : String(input.document_path).trim();
  const subjectName = input.subject_name == null || input.subject_name === "" ? null : String(input.subject_name).trim();
  const achievementDate = input.achievement_date == null || input.achievement_date === "" ? year + "-01-01" : String(input.achievement_date);
  const medalType = input.medal_type == null || input.medal_type === "" ? null : String(input.medal_type);
  const imagePathPattern = new RegExp("^" + result.context.tenantId + "/(?:[A-Za-z0-9-]+\\.(jpg|png|webp|avif)|hall-of-fame/[A-Za-z0-9-]+\\.(jpg|png|webp|avif))$", "i");
  const documentPathPattern = new RegExp("^" + result.context.tenantId + "/(?:[A-Za-z0-9-]+\\.(pdf|jpg|png)|hall-of-fame/[A-Za-z0-9-]+\\.(pdf|jpg|png))$", "i");
  const recipient = input.recipient_display == null || input.recipient_display === "" ? null : String(input.recipient_display).trim();
  const consent = typeof input.consent_status === "string" ? input.consent_status : "pending";
  const minor = input.minor_subject === true;
  const guardian = input.guardian_consent_confirmed === true;
  const level = input.achievement_level == null || input.achievement_level === "" ? null : String(input.achievement_level);
  const competition = input.competition_name == null || input.competition_name === "" ? null : String(input.competition_name).trim();
  const sport = input.sport_type == null || input.sport_type === "" ? null : String(input.sport_type).trim();
  const description = input.description == null || input.description === "" ? null : String(input.description).trim();
  if (!types.has(honorType) || title.length < 3 || title.length > 200 || !Number.isInteger(year) || year < 1900 || year > 2200 ||
      (level !== null && !levels.has(level)) || (imagePath !== null && (!imagePathPattern.test(imagePath) || imagePath.length > 240)) ||
      (documentPath !== null && (!documentPathPattern.test(documentPath) || documentPath.length > 260)) ||
      (subjectName !== null && (subjectName.length < 2 || subjectName.length > 160)) ||
      !isValidHallOfFameDateOnly(achievementDate) ||
      (medalType !== null && !["gold","silver","bronze"].includes(medalType)) ||
      (recipient !== null && (recipient.length < 2 || recipient.length > 120)) ||
      !["pending","approved","not_required"].includes(consent) ||
      (recipient !== null && consent !== "approved") ||
      (minor && !guardian) ||
      (competition !== null && competition.length > 200) || (sport !== null && sport.length > 100) ||
      (description !== null && description.length > 3000)) {
    return NextResponse.json({ error: "اطلاعات افتخار یا وضعیت رضایت معتبر نیست." }, { status: 400, headers: noStore });
  }
  const catalogue = await resolveSportCatalogueSelection(result.context.supabase, input.sport_catalogue_id, sport);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400, headers: noStore });
  const { data, error } = await result.context.supabase.from("sports_honors").insert({
    tenant_id: result.context.tenantId, honor_type: honorType, title, achievement_year: year,
    competition_name: competition, sport_type: catalogue.label, sport_catalogue_id: catalogue.id, achievement_level: level, description,
    image_path: imagePath, document_path: documentPath, subject_name: subjectName ?? recipient,
    recipient_display: recipient, consent_status: consent, achievement_date: achievementDate, medal_type: medalType,
    minor_subject: minor, guardian_consent_confirmed: guardian, created_by: result.context.user.id,
  }).select("id,title,is_public,achievement_year").single();
  if (error) return NextResponse.json({ error: "ثبت افتخار انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ honor: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id)) return NextResponse.json({ error: "شناسه افتخار معتبر نیست." }, { status: 400, headers: noStore });

  const { data: current, error: readError } = await result.context.supabase.from("sports_honors")
    .select("id,subject_name,recipient_display,consent_status,minor_subject,guardian_consent_confirmed")
    .eq("id", input.id).eq("tenant_id", result.context.tenantId).maybeSingle();
  if (readError) return NextResponse.json({ error: "بررسی شرایط افتخار ناموفق بود." }, { status: 400, headers: noStore });
  if (!current) return NextResponse.json({ error: "افتخار در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  if (input.action === "consent") {
    if (input.confirmed !== true) return NextResponse.json({ error: "برای ثبت رضایت باید تأیید صریح انجام شود." }, { status: 400, headers: noStore });
    const guardianConfirmed = current.minor_subject ? input.guardian_confirmed === true : false;
    if (current.minor_subject && !guardianConfirmed) return NextResponse.json({ error: "تأیید سرپرست قانونی برای فرد زیر سن قانونی الزامی است." }, { status: 409, headers: noStore });
    const approvedRecipient = current.subject_name || current.recipient_display || null;
    const { data, error } = await result.context.supabase.from("sports_honors")
      .update({
        consent_status: approvedRecipient ? "approved" : "not_required",
        recipient_display: approvedRecipient,
        guardian_consent_confirmed: guardianConfirmed,
      })
      .eq("id", input.id).eq("tenant_id", result.context.tenantId)
      .select("id,consent_status,recipient_display,guardian_consent_confirmed").maybeSingle();
    if (error) return NextResponse.json({ error: "ثبت بررسی رضایت ناموفق بود." }, { status: 400, headers: noStore });
    return NextResponse.json({ consent: data }, { headers: noStore });
  }

  if (input.action !== "publish" || typeof input.publish !== "boolean") {
    return NextResponse.json({ error: "عملیات درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (input.publish && (current.consent_status === "revoked" || (Boolean(current.subject_name || current.recipient_display) && current.consent_status !== "approved") ||
      (current.minor_subject && !current.guardian_consent_confirmed))) {
    return NextResponse.json({ error: "برای انتشار نام یا تصویر فرد، وضعیت رضایت لازم و در مورد افراد زیر سن قانونی تأیید سرپرست باید ثبت شود." }, { status: 409, headers: noStore });
  }
  const update = input.publish
    ? { is_public: true, published_at: new Date().toISOString(), published_by: result.context.user.id }
    : { is_public: false, published_at: null, published_by: null };
  const { data, error } = await result.context.supabase.from("sports_honors").update(update)
    .eq("id", input.id).eq("tenant_id", result.context.tenantId).select("id,is_public,published_at").maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر وضعیت انتشار ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ publication: data }, { headers: noStore });
}
