import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { encryptMemberPrivate, type EncryptedMemberPrivate } from "@/lib/security/member-private-crypto";
import { parseMemberPrivatePayload } from "@/lib/security/member-private-validation";
import { base64ToPostgresBytea } from "@/lib/security/member-private-bytea";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const ALLOWED_KINDS = new Set(["athlete", "coach", "referee"]);

function validDate(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateProfile(kind: string, value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const profile = value as Record<string, unknown>;
  const allowed = kind === "athlete"
    ? ["code", "gender", "county", "status"]
    : kind === "coach"
      ? ["code", "specialty", "grade", "valid_until", "status"]
      : ["code", "grade", "permitted_sports", "valid_until", "status"];
  if (Object.keys(profile).some((key) => !allowed.includes(key))) return null;
  for (const key of ["code", "gender", "county", "specialty", "grade", "status"]) {
    if (key in profile && profile[key] !== null &&
        (typeof profile[key] !== "string" || profile[key].length > 150)) return null;
  }
  if ("valid_until" in profile && !validDate(profile.valid_until)) return null;
  if (kind === "athlete" && profile.gender != null &&
      !["female", "male", "unspecified"].includes(String(profile.gender))) return null;
  if (kind === "referee" && "permitted_sports" in profile &&
      (!Array.isArray(profile.permitted_sports) ||
       profile.permitted_sports.length > 30 ||
       profile.permitted_sports.some((v) => typeof v !== "string" || v.trim().length === 0 || v.length > 100))) return null;
  if (profile.status != null &&
      !["pending", "active", "inactive", "suspended", "expired"].includes(String(profile.status))) return null;
  return profile;
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان مجاز به ایجاد پرونده تخصصی است." },
      { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات پرونده معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => !["kind", "full_name", "sport_type", "profile", "privateData"].includes(key))) {
    return NextResponse.json({ error: "فیلد اضافی در درخواست پذیرفته نیست." }, { status: 400, headers: noStore });
  }

  const kind = input.kind;
  const fullName = input.full_name;
  const sportType = input.sport_type;
  if (typeof kind !== "string" || !ALLOWED_KINDS.has(kind) ||
      typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 150 ||
      !(sportType === null || sportType === undefined || typeof sportType === "string") ||
      (typeof sportType === "string" && sportType.trim().length > 100)) {
    return NextResponse.json({ error: "نوع پرونده، نام یا رشته معتبر نیست." }, { status: 400, headers: noStore });
  }

  const profile = validateProfile(kind, input.profile);
  const privateData = parseMemberPrivatePayload(input.privateData);
  if (!profile || !privateData) {
    return NextResponse.json({ error: "اطلاعات تخصصی یا اطلاعات خصوصی معتبر نیست." }, { status: 400, headers: noStore });
  }

  // Generate the member UUID first so AES-GCM AAD is bound to the exact persisted ID.
  const memberId = randomUUID();
  let encrypted: EncryptedMemberPrivate;
  try {
    encrypted = encryptMemberPrivate(privateData, context.tenantId, memberId);
  } catch {
    return NextResponse.json({ error: "سرویس رمزنگاری روی سرور پیکربندی نشده است." },
      { status: 503, headers: noStore });
  }

  // One RPC transaction creates the directory row, specialist profile and encrypted sidecar.
  const { data, error } = await context.supabase.rpc("create_sports_specialist_encrypted", {
    p_member_id: memberId,
    p_tenant_id: context.tenantId,
    p_kind: kind,
    p_full_name: fullName.trim(),
    p_sport_type: typeof sportType === "string" ? sportType.trim() : null,
    p_profile: profile,
    p_encrypted_payload: base64ToPostgresBytea(encrypted.encrypted_payload),
    p_nonce: base64ToPostgresBytea(encrypted.nonce),
    p_auth_tag: base64ToPostgresBytea(encrypted.auth_tag),
    p_key_version: encrypted.key_version,
    p_encryption_algorithm: encrypted.encryption_algorithm,
  });

  if (error) {
    const forbidden = error.code === "42501";
    return NextResponse.json({ error: forbidden ? "اجازه ایجاد پرونده در این سازمان را ندارید." : "ایجاد پرونده تخصصی ناموفق بود." },
      { status: forbidden ? 403 : 400, headers: noStore });
  }

  const created = Array.isArray(data) ? data[0] : null;
  if (!created?.member_id || !created?.profile_id) {
    return NextResponse.json({ error: "پاسخ ثبت پرونده معتبر نیست." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ specialist: created },
    { status: 201, headers: noStore });
}
