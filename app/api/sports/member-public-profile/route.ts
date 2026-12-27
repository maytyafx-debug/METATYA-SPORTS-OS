import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const runtime = "nodejs";
const BUCKET = "sports-athlete-profiles";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function validImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (file.type === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

function requiresGuardian(birthDate: string | null | undefined) {
  if (!birthDate) return true;
  const parsed = new Date(`${birthDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return true;
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < parsed.getUTCMonth() ||
    (now.getUTCMonth() === parsed.getUTCMonth() && now.getUTCDate() < parsed.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age < 18;
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "owner" && context.role !== "admin") return NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مشاهده رضایت انتشار است." }, { status: 403, headers: noStore });
  const memberId = request.nextUrl.searchParams.get("member_id");
  if (!memberId || !UUID.test(memberId)) return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_member_public_profiles")
    .select("member_id,consent_status,is_public,guardian_consent_required,guardian_consent_confirmed")
    .eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (error) return NextResponse.json({ error: "دریافت وضعیت رضایت انتشار ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ profile: data ?? null }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (context.role !== "owner" && context.role !== "admin") return NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مدیریت تصویر عمومی ورزشکار است." }, { status: 403, headers: noStore });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم تصویر معتبر نیست." }, { status: 400, headers: noStore });
  const memberId = form.get("member_id");
  const file = form.get("file");
  const consentConfirmed = form.get("consent_confirmed") === "true";
  if (typeof memberId !== "string" || !UUID.test(memberId)) return NextResponse.json({ error: "شناسه پرونده معتبر نیست." }, { status: 400, headers: noStore });
  const { data: member, error: memberError } = await context.supabase.from("sports_members")
    .select("id").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "پرونده عضو در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  // Never trust guardian status posted by the browser. Read the private birth date
  // and fail closed when it is missing or unavailable.
  const { data: privateMember, error: privateMemberError } = await context.supabase
    .from("sports_member_private")
    .select("birth_date")
    .eq("member_id", memberId)
    .maybeSingle();
  const guardianRequired = privateMemberError
    ? true
    : requiresGuardian(privateMember?.birth_date ?? null);
  const { data: activeMediaConsent, error: mediaConsentError } = await context.supabase
    .from("sports_member_media_consents")
    .select("id,scopes,signer_role")
    .eq("tenant_id", context.tenantId)
    .eq("member_id", memberId)
    .eq("status", "active")
    .maybeSingle();
  const hasScopedPhotoConsent = !mediaConsentError
    && Array.isArray(activeMediaConsent?.scopes)
    && activeMediaConsent.scopes.includes("profile_photo")
    && (guardianRequired
      ? activeMediaConsent.signer_role === "guardian"
      : activeMediaConsent.signer_role === "athlete");
  const guardianConfirmed = guardianRequired && hasScopedPhotoConsent;

  let newPath: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_SIZE || !extensions[file.type] || !(await validImage(file))) {
      return NextResponse.json({ error: "تصویر باید JPG، PNG یا WebP معتبر و حداکثر ۵ مگابایت باشد." }, { status: 400, headers: noStore });
    }
    newPath = `${context.tenantId}/${memberId}/${randomUUID()}.${extensions[file.type]}`;
    const { error } = await context.supabase.storage.from(BUCKET).upload(newPath, file, {
      contentType: file.type, upsert: false, cacheControl: "3600",
    });
    if (error) return NextResponse.json({ error: "بارگذاری تصویر در مخزن خصوصی ناموفق بود." }, { status: 400, headers: noStore });
  }

  const { data: previous } = await context.supabase.from("sports_member_public_profiles")
    .select("photo_path").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  const photoPath = newPath ?? previous?.photo_path ?? null;
  if (consentConfirmed && !photoPath) {
    if (newPath) await context.supabase.storage.from(BUCKET).remove([newPath]);
    return NextResponse.json({ error: "برای تأیید انتشار، ابتدا تصویر ورزشکار را بارگذاری کنید." }, { status: 400, headers: noStore });
  }
  const publishable = consentConfirmed && hasScopedPhotoConsent && Boolean(photoPath);
  const { data, error } = await context.supabase.from("sports_member_public_profiles").upsert({
    tenant_id: context.tenantId, member_id: memberId, photo_path: photoPath,
    consent_status: publishable ? "approved" : consentConfirmed ? "pending" : "revoked",
    is_public: publishable, guardian_consent_required: guardianRequired,
    guardian_consent_confirmed: guardianConfirmed,
    consent_confirmed_at: consentConfirmed && !guardianRequired ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(), updated_by: context.user.id,
  }, { onConflict: "tenant_id,member_id" }).select("member_id,consent_status,is_public,guardian_consent_required,guardian_consent_confirmed,updated_at").single();
  if (error || !data) {
    if (newPath) await context.supabase.storage.from(BUCKET).remove([newPath]);
    return NextResponse.json({ error: "ذخیره وضعیت رضایت و تصویر ناموفق بود." }, { status: 400, headers: noStore });
  }
  const message = publishable
    ? "تصویر با اتکا به مدرک امضاشده و دامنه مجوز ثبت‌شده قابل انتشار است."
    : guardianRequired
      ? "تصویر ذخیره شد؛ برای انتشار، مدرک امضاشده سرپرست با دامنه تصویر پروفایل باید در ماژول مجوز رسانه‌ای ثبت شود."
      : "تصویر ذخیره شد؛ برای انتشار، مدرک امضاشده ورزشکار با دامنه تصویر پروفایل باید ثبت شود.";
  return NextResponse.json({ profile: data, message }, { status: 200, headers: noStore });
}
