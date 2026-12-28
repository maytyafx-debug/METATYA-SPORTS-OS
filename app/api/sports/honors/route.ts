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
    .select("id,honor_type,title,competition_name,sport_type,sport_catalogue_id,achievement_year,achievement_level,description,image_path,subject_name,recipient_display,consent_status,minor_subject,guardian_consent_confirmed,is_public,published_at,created_at,achievement_date,medal_type,document_path,legacy_hall_of_fame_id,subject_kind,member_id,team_name,is_archived,submission_status,review_note,reviewed_at,reviewed_by")
    .eq("tenant_id", result.context.tenantId).eq("is_archived", false).order("achievement_year", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: "دریافت افتخارات ناموفق بود." }, { status: 500, headers: noStore });
  const linkedMemberIds = [...new Set((data ?? []).map((honor) => honor.member_id).filter((id): id is string => typeof id === "string"))];
  const { data: linkedMembers, error: linkedMembersError } = linkedMemberIds.length
    ? await result.context.supabase.from("sports_members").select("id,full_name")
        .eq("tenant_id", result.context.tenantId).in("id", linkedMemberIds)
    : { data: [], error: null };
  if (linkedMembersError) return NextResponse.json({ error: "اتصال افتخارات به بانک اطلاعات ورزشکاران ناموفق بود." }, { status: 500, headers: noStore });
  const linkedNames = new Map((linkedMembers ?? []).map((member) => [member.id, member.full_name]));
  const honors = await Promise.all((data ?? []).map(async (honor) => {
    const [imageResult, documentResult] = await Promise.all([
      honor.image_path
        ? result.context!.supabase.storage.from("sports-honors").createSignedUrl(honor.image_path, 3600)
        : Promise.resolve({ data: null, error: null }),
      honor.document_path
        ? result.context!.supabase.storage.from("sports-honors").createSignedUrl(honor.document_path, 3600)
        : Promise.resolve({ data: null, error: null }),
    ]);
    const canonicalName = honor.member_id ? linkedNames.get(honor.member_id) ?? null : null;
    return {
      ...honor,
      member_name: canonicalName,
      subject_name: canonicalName ?? honor.subject_name,
      recipient_display: canonicalName ?? honor.recipient_display,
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
  const subjectKind = input.subject_kind === "team" ? "team" : "person";
  const memberId = input.member_id == null || input.member_id === "" ? null : input.member_id;
  const memberIds = Array.isArray(input.member_ids) ? input.member_ids : [];
  if (memberId !== null && (typeof memberId !== "string" || !UUID.test(memberId))) {
    return NextResponse.json({ error: "پرونده هویتی انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }
  let linkedMemberName: string | null = null;
  if (typeof memberId === "string") {
    const { data: linkedMember, error: linkedMemberError } = await result.context.supabase.from("sports_members")
      .select("id,full_name").eq("id", memberId).eq("tenant_id", result.context.tenantId).maybeSingle();
    if (linkedMemberError || !linkedMember) return NextResponse.json({ error: "پرونده ورزشکار در بانک اطلاعات همین سازمان پیدا نشد." }, { status: 404, headers: noStore });
    linkedMemberName = linkedMember.full_name;
  }
  if (memberIds.length > 100 || memberIds.some((id) => typeof id !== "string" || !UUID.test(id))) {
    return NextResponse.json({ error: "فهرست اعضای تیم معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (subjectKind === "team" && (memberId !== null || typeof input.team_name !== "string" || input.team_name.trim().length < 2 || recipient !== null)) {
    return NextResponse.json({ error: "برای افتخار تیمی، نام تیم و اعضای معتبر را انتخاب کنید؛ نام فردی نباید ثبت شود." }, { status: 400, headers: noStore });
  }
  const catalogue = await resolveSportCatalogueSelection(result.context.supabase, input.sport_catalogue_id, sport);
  if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400, headers: noStore });
  if (subjectKind === "team") {
    const { data: teamHonorId, error: teamError } = await result.context.supabase.rpc("create_sports_team_honor", {
      p_tenant_id: result.context.tenantId, p_team_name: String(input.team_name).trim(),
      p_title: title, p_honor_type: honorType, p_competition_name: competition,
      p_sport_type: catalogue.label, p_achievement_year: year, p_achievement_date: achievementDate,
      p_achievement_level: level, p_medal_type: medalType, p_description: description,
      p_image_path: imagePath, p_document_path: documentPath, p_member_ids: memberIds,
    });
    if (teamError) return NextResponse.json({ error: "ثبت یکپارچه افتخار تیمی انجام نشد؛ اطلاعات تیم و اعضا را بررسی کنید." }, { status: 400, headers: noStore });
    return NextResponse.json({ honor: { id: teamHonorId, title, achievement_year: year, subject_kind: "team" } }, { status: 201, headers: noStore });
  }
  const { data, error } = await result.context.supabase.from("sports_honors").insert({
    tenant_id: result.context.tenantId, subject_kind: "person", member_id: memberId, honor_type: honorType, title, achievement_year: year,
    competition_name: competition, sport_type: catalogue.label, sport_catalogue_id: catalogue.id, achievement_level: level, description,
    image_path: imagePath, document_path: documentPath, subject_name: linkedMemberName ?? subjectName ?? recipient,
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
    .select("id,subject_name,recipient_display,consent_status,minor_subject,guardian_consent_confirmed,member_id,subject_kind,team_name,is_public")
    .eq("id", input.id).eq("tenant_id", result.context.tenantId).maybeSingle();
  if (readError) return NextResponse.json({ error: "بررسی شرایط افتخار ناموفق بود." }, { status: 400, headers: noStore });
  if (!current) return NextResponse.json({ error: "افتخار در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  if (input.action === "review") {
    const reviewStatus = typeof input.submission_status === "string" ? input.submission_status : "";
    const reviewNote = typeof input.review_note === "string" ? input.review_note.trim() : "";
    if (!["approved", "rejected", "needs_info"].includes(reviewStatus) || reviewNote.length > 1000) {
      return NextResponse.json({ error: "تصمیم یا یادداشت بررسی معتبر نیست." }, { status: 400, headers: noStore });
    }
    const { data, error } = await result.context.supabase.from("sports_honors")
      .update({ submission_status: reviewStatus, review_note: reviewNote || null })
      .eq("id", input.id).eq("tenant_id", result.context.tenantId)
      .select("id,submission_status,review_note,reviewed_by,reviewed_at").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "ثبت نتیجه بررسی سابقه ناموفق بود." }, { status: 400, headers: noStore });
    return NextResponse.json({ review: data }, { headers: noStore });
  }

  if (input.action === "archive") {
    const { data, error } = await result.context.supabase.from("sports_honors")
      .update({ is_archived: true, is_public: false, published_at: null, published_by: null,
        archived_at: new Date().toISOString(), archived_by: result.context.user.id })
      .eq("id", input.id).eq("tenant_id", result.context.tenantId)
      .select("id,is_archived").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "بایگانی افتخار انجام نشد." }, { status: 400, headers: noStore });
    return NextResponse.json({ archived: true, honor: data }, { headers: noStore });
  }

  if (input.action === "edit") {
    const honorType = typeof input.honor_type === "string" ? input.honor_type : "";
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const year = Number(input.achievement_year);
    const level = input.achievement_level == null || input.achievement_level === "" ? null : String(input.achievement_level);
    const competition = input.competition_name == null || input.competition_name === "" ? null : String(input.competition_name).trim();
    const sport = input.sport_type == null || input.sport_type === "" ? null : String(input.sport_type).trim();
    const description = input.description == null || input.description === "" ? null : String(input.description).trim();
    const achievementDate = input.achievement_date == null || input.achievement_date === "" ? year + "-01-01" : String(input.achievement_date);
    const medalType = input.medal_type == null || input.medal_type === "" ? null : String(input.medal_type);
    const imagePath = input.image_path == null || input.image_path === "" ? null : String(input.image_path).trim();
    const documentPath = input.document_path == null || input.document_path === "" ? null : String(input.document_path).trim();
    const subjectName = input.subject_name == null || input.subject_name === "" ? null : String(input.subject_name).trim();
    const recipient = input.recipient_display == null || input.recipient_display === "" ? null : String(input.recipient_display).trim();
    const consent = typeof input.consent_status === "string" ? input.consent_status : "pending";
    const minor = input.minor_subject === true;
    const guardian = input.guardian_consent_confirmed === true;
    const imagePattern = new RegExp("^" + result.context.tenantId + "/(?:[A-Za-z0-9-]+\\.(jpg|png|webp|avif)|hall-of-fame/[A-Za-z0-9-]+\\.(jpg|png|webp|avif))$", "i");
    const documentPattern = new RegExp("^" + result.context.tenantId + "/(?:[A-Za-z0-9-]+\\.(pdf|jpg|png)|hall-of-fame/[A-Za-z0-9-]+\\.(pdf|jpg|png))$", "i");
    const memberId = input.member_id == null || input.member_id === "" ? null : input.member_id;
    if (!types.has(honorType) || title.length < 2 || title.length > 200 || !Number.isInteger(year) || year < 1900 || year > 2200 ||
      (level !== null && !levels.has(level)) || !isValidHallOfFameDateOnly(achievementDate) ||
      (medalType !== null && !["gold","silver","bronze"].includes(medalType)) ||
      (subjectName !== null && (subjectName.length < 2 || subjectName.length > 160)) ||
      (recipient !== null && (recipient.length < 2 || recipient.length > 120)) ||
      !["pending","approved","not_required","revoked"].includes(consent) ||
      (recipient !== null && consent !== "approved") || (minor && !guardian) ||
      (memberId !== null && (typeof memberId !== "string" || !UUID.test(memberId))) ||
      (imagePath !== null && (!imagePattern.test(imagePath) || imagePath.length > 240)) ||
      (documentPath !== null && (!documentPattern.test(documentPath) || documentPath.length > 260)) ||
      (competition !== null && competition.length > 200) || (sport !== null && sport.length > 100) ||
      (description !== null && description.length > 3000) || current.subject_kind === "team") {
      return NextResponse.json({ error: "اطلاعات ویرایش افتخار معتبر نیست؛ رکورد تیمی از این مسیر ویرایش نمی‌شود." }, { status: 400, headers: noStore });
    }
    let linkedMemberName: string | null = null;
    if (typeof memberId === "string") {
      const { data: linkedMember, error: linkedMemberError } = await result.context.supabase.from("sports_members")
        .select("id,full_name").eq("id", memberId).eq("tenant_id", result.context.tenantId).maybeSingle();
      if (linkedMemberError || !linkedMember) return NextResponse.json({ error: "پرونده ورزشکار در بانک اطلاعات همین سازمان پیدا نشد." }, { status: 404, headers: noStore });
      linkedMemberName = linkedMember.full_name;
    }
    const catalogue = await resolveSportCatalogueSelection(result.context.supabase, input.sport_catalogue_id, sport);
    if (!catalogue.ok) return NextResponse.json({ error: catalogue.error }, { status: 400, headers: noStore });
    const { data, error } = await result.context.supabase.from("sports_honors").update({
      honor_type: honorType, title, achievement_year: year, achievement_date: achievementDate,
      competition_name: competition, sport_type: catalogue.label, sport_catalogue_id: catalogue.id,
      achievement_level: level, medal_type: medalType, description, image_path: imagePath,
      document_path: documentPath, subject_name: linkedMemberName ?? subjectName ?? recipient, recipient_display: linkedMemberName ?? recipient,
      consent_status: consent, minor_subject: minor, guardian_consent_confirmed: guardian,
      member_id: memberId,
    }).eq("id", input.id).eq("tenant_id", result.context.tenantId)
      .select("id,title,achievement_year,member_id").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "ذخیره ویرایش افتخار انجام نشد." }, { status: 400, headers: noStore });
    return NextResponse.json({ honor: data }, { headers: noStore });
  }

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
