import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { isValidHallOfFameDateOnly } from "@/lib/sports/hall-of-fame";

export const runtime = "nodejs";
const BUCKET = "sports-honors";
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const types = new Set(["championship", "cup", "medal", "title", "achievement"]);
const levels = new Set(["local", "provincial", "national", "international"]);
const extensions: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
type HonorRow = { id: string; title: string; honor_type: string; competition_name: string | null; achievement_year: number; achievement_date: string | null; achievement_level: string | null; medal_type: string | null; description: string | null; submission_status: string; review_note: string | null; consent_status: string; is_public: boolean; document_path: string | null; created_at: string };

async function athleteContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (context.role !== "member") return { context: null, response: NextResponse.json({ error: "این عملیات فقط برای حساب ورزشکار متصل به پرونده فعال است." }, { status: 403, headers: noStore }) };
  const { data: account, error } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  if (error || !account?.member_id) return { context: null, response: NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore }) };
  return { context, memberId: account.member_id, response: null };
}

function ageFromBirthDate(value: string | null) {
  if (!value) return null;
  const birth = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const month = now.getUTCMonth() - birth.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

async function validEvidence(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "application/pdf") return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (file.type === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function GET(request: NextRequest) {
  const result = await athleteContext(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase.from("sports_honors")
    .select("id,title,honor_type,competition_name,achievement_year,achievement_date,achievement_level,medal_type,description,submission_status,review_note,consent_status,is_public,document_path,created_at")
    .eq("tenant_id", result.context.tenantId).eq("member_id", result.memberId)
    .eq("subject_kind", "person").eq("is_archived", false)
    .order("achievement_year", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت سوابق افتخار ناموفق بود." }, { status: 500, headers: noStore });
  const honors = await Promise.all(((data ?? []) as HonorRow[]).map(async (honor) => {
    if (!honor.document_path) return { ...honor, evidence_url: null };
    const { data: signed, error: signedError } = await result.context!.supabase.storage.from(BUCKET).createSignedUrl(honor.document_path, 300);
    return { ...honor, evidence_url: signedError ? null : signed?.signedUrl ?? null };
  }));
  return NextResponse.json({ honors }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await athleteContext(request);
  if (!result.context) return result.response!;
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم ثبت سابقه معتبر نیست." }, { status: 400, headers: noStore });
  const title = String(form.get("title") ?? "").trim();
  const honorType = String(form.get("honor_type") ?? "achievement");
  const year = Number(form.get("achievement_year"));
  const dateValue = String(form.get("achievement_date") ?? "").trim();
  const achievementDate = dateValue || `${year}-01-01`;
  const levelValue = String(form.get("achievement_level") ?? "").trim();
  const medalValue = String(form.get("medal_type") ?? "").trim();
  const competition = String(form.get("competition_name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const file = form.get("evidence");
  if (!types.has(honorType) || title.length < 3 || title.length > 200 || !Number.isInteger(year) || year < 1900 || year > 2200
    || (levelValue && !levels.has(levelValue)) || (medalValue && !["gold", "silver", "bronze"].includes(medalValue))
    || (competition && competition.length > 200) || description.length > 3000
    || !/^\d{4}-\d{2}-\d{2}$/.test(achievementDate) || new Date(`${achievementDate}T00:00:00Z`).toISOString().slice(0, 10) !== achievementDate) {
    return NextResponse.json({ error: "اطلاعات سابقه یا تاریخ آن معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (file !== null && (!(file instanceof File) || !file.size || file.size > MAX_FILE_SIZE || !extensions[file.type])) {
    return NextResponse.json({ error: "مدرک باید PDF یا تصویر JPG، PNG یا WebP و حداکثر ۸ مگابایت باشد." }, { status: 400, headers: noStore });
  }
  if (file instanceof File && !(await validEvidence(file))) {
    return NextResponse.json({ error: "محتوای مدرک با نوع فایل اعلام‌شده مطابقت ندارد." }, { status: 400, headers: noStore });
  }
  const { data: member, error: memberError } = await result.context.supabase.from("sports_members")
    .select("id,full_name,sport_type").eq("id", result.memberId).eq("tenant_id", result.context.tenantId).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "پرونده ورزشکار پیدا نشد." }, { status: 404, headers: noStore });
  const { data: privateInfo } = await result.context.supabase.from("sports_member_private")
    .select("birth_date").eq("tenant_id", result.context.tenantId).eq("member_id", result.memberId).maybeSingle();
  const age = ageFromBirthDate(privateInfo?.birth_date ?? null);
  const minor = age === null || age < 18;
  const id = randomUUID();
  let documentPath: string | null = null;
  if (file instanceof File) {
    documentPath = `${result.context.tenantId}/${result.memberId}/${id}.${extensions[file.type]}`;
    const { error: uploadError } = await result.context.supabase.storage.from(BUCKET).upload(documentPath, file, { contentType: file.type, upsert: false, cacheControl: "3600" });
    if (uploadError) return NextResponse.json({ error: "بارگذاری مدرک افتخار انجام نشد." }, { status: 400, headers: noStore });
  }
  const { data, error } = await result.context.supabase.from("sports_honors").insert({
    id, tenant_id: result.context.tenantId, member_id: result.memberId, subject_kind: "person",
    honor_type: honorType, title, achievement_year: year, achievement_date: achievementDate,
    competition_name: competition || null, sport_type: member.sport_type,
    achievement_level: levelValue || null, medal_type: medalValue || null, description: description || null,
    subject_name: member.full_name, recipient_display: null, consent_status: "pending",
    minor_subject: minor, guardian_consent_confirmed: false, is_public: false,
    submission_status: "pending", document_path: documentPath, created_by: result.context.user.id,
  }).select("id,title,submission_status,achievement_year,document_path").single();
  if (error || !data) {
    if (documentPath) await result.context.supabase.storage.from(BUCKET).remove([documentPath]);
    return NextResponse.json({ error: "ثبت سابقه در پرونده انجام نشد." }, { status: 400, headers: noStore });
  }
  return NextResponse.json({ honor: data, message: "سابقه ثبت شد و تا بررسی مدیر، افتخار رسمی یا عمومی محسوب نمی‌شود." }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await athleteContext(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "درخواست ویرایش معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string") return NextResponse.json({ error: "شناسه سابقه معتبر نیست." }, { status: 400, headers: noStore });
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const year = Number(input.achievement_year);
  const description = input.description == null ? "" : String(input.description).trim();
  if (title.length < 3 || title.length > 200 || !Number.isInteger(year) || year < 1900 || year > 2200 || description.length > 3000) {
    return NextResponse.json({ error: "اطلاعات ویرایش معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await result.context.supabase.from("sports_honors").update({
    title, achievement_year: year, description: description || null,
  }).eq("id", input.id).eq("tenant_id", result.context.tenantId).eq("member_id", result.memberId)
    .eq("submission_status", "pending").eq("is_public", false)
    .select("id,title,submission_status,achievement_year").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "فقط سابقه در انتظار بررسی قابل ویرایش است." }, { status: 400, headers: noStore });
  return NextResponse.json({ honor: data }, { headers: noStore });
}
