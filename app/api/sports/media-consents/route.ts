import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const BUCKET = "sports-media-consent-evidence";
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedScopes = new Set(["public_name", "event_photos", "profile_photo", "honors"]);
const extensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

async function managerContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مدیر یا مالک سازمان مجاز به مدیریت مجوز رسانه‌ای است." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

async function validEvidence(file: File) {
  if (file.size < 12 || file.size > MAX_FILE_SIZE || !extensions[file.type]) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "application/pdf") return String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  return false;
}

export async function GET(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const [{ data: members, error: memberError }, { data: consents, error: consentError }] = await Promise.all([
    result.context.supabase.from("sports_members")
      .select("id,full_name,status")
      .eq("tenant_id", result.context.tenantId)
      .is("merged_into_member_id", null)
      .order("full_name", { ascending: true }).limit(500),
    result.context.supabase.from("sports_member_media_consents")
      .select("id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,status,recorded_at,revoked_at")
      .eq("tenant_id", result.context.tenantId)
      .order("recorded_at", { ascending: false }).limit(200),
  ]);
  if (memberError || consentError) return NextResponse.json({ error: "دریافت پرونده‌ها یا مجوزهای رسانه‌ای ناموفق بود." }, { status: 500, headers: noStore });

  const records = await Promise.all((consents ?? []).map(async (item) => {
    const { data } = await result.context!.supabase.storage.from(BUCKET).createSignedUrl(item.evidence_path, 300);
    return { ...item, evidence_url: data?.signedUrl ?? null };
  }));
  return NextResponse.json({ members: members ?? [], consents: records }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم ثبت مجوز معتبر نیست." }, { status: 400, headers: noStore });

  const memberId = form.get("member_id");
  const signerName = form.get("signer_name");
  const signerRole = form.get("signer_role");
  const signedOn = form.get("signed_on");
  const rawScopes = form.get("scopes");
  const file = form.get("evidence");
  if (typeof memberId !== "string" || !UUID.test(memberId)
      || typeof signerName !== "string" || signerName.trim().length < 2 || signerName.trim().length > 150
      || (signerRole !== "athlete" && signerRole !== "guardian")
      || typeof signedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(signedOn)
      || typeof rawScopes !== "string"
      || !(file instanceof File) || !(await validEvidence(file))) {
    return NextResponse.json({ error: "اطلاعات امضاکننده، دامنه مجوز، تاریخ یا فایل امضاشده معتبر نیست." }, { status: 400, headers: noStore });
  }

  let scopes: unknown;
  try { scopes = JSON.parse(rawScopes); } catch { scopes = null; }
  if (!Array.isArray(scopes) || scopes.length < 1 || scopes.length > 4
      || scopes.some((scope) => typeof scope !== "string" || !allowedScopes.has(scope))
      || new Set(scopes).size !== scopes.length) {
    return NextResponse.json({ error: "دامنه‌های مجوز رسانه‌ای معتبر نیستند." }, { status: 400, headers: noStore });
  }

  const { data: member, error: memberError } = await result.context.supabase
    .from("sports_members").select("id")
    .eq("id", memberId).eq("tenant_id", result.context.tenantId)
    .eq("status", "active").is("merged_into_member_id", null).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "پرونده مرجع فعال در سازمان جاری پیدا نشد." }, { status: 404, headers: noStore });

  const extension = extensions[file.type];
  const evidencePath = `${result.context.tenantId}/${memberId}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await result.context.supabase.storage.from(BUCKET).upload(evidencePath, file, {
    contentType: file.type, upsert: false, cacheControl: "3600",
  });
  if (uploadError) return NextResponse.json({ error: "ذخیره امن مدرک امضاشده ناموفق بود." }, { status: 400, headers: noStore });

  const { data, error } = await result.context.supabase.rpc("record_sports_member_media_consent", {
    p_tenant_id: result.context.tenantId,
    p_member_id: memberId,
    p_scopes: scopes,
    p_signer_name: signerName.trim(),
    p_signer_role: signerRole,
    p_signed_on: signedOn,
    p_evidence_path: evidencePath,
  });
  if (error) {
    await result.context.supabase.storage.from(BUCKET).remove([evidencePath]);
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : error.code === "23505" ? 409 : 400;
    const message = error.message?.includes("Guardian signature")
      ? "برای فرد زیر ۱۸ سال یا با سن نامشخص، مدرک باید با امضای سرپرست ثبت شود."
      : error.message?.includes("Adult member")
        ? "برای فرد بزرگسال، مدرک باید با امضای خود ورزشکار ثبت شود."
        : "ثبت مجوز انجام نشد؛ احتمالاً برای این پرونده یک مجوز فعال وجود دارد.";
    return NextResponse.json({ error: message }, { status, headers: noStore });
  }
  return NextResponse.json({ consent_id: data, message: "مدرک امضاشده به‌صورت خصوصی ذخیره و مجوز با دامنه مشخص ثبت شد." }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await managerContext(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (input.action !== "revoke" || typeof input.consent_id !== "string" || !UUID.test(input.consent_id)) {
    return NextResponse.json({ error: "شناسه یا عملیات لغو معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await result.context.supabase.rpc("revoke_sports_member_media_consent", {
    p_tenant_id: result.context.tenantId,
    p_consent_id: input.consent_id,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
    return NextResponse.json({ error: "لغو مجوز رسانه‌ای انجام نشد." }, { status, headers: noStore });
  }
  return NextResponse.json({ revoked: data === true }, { headers: noStore });
}
