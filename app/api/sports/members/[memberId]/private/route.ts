import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import {
  decryptMemberPrivate,
  encryptMemberPrivate,
  type EncryptedMemberPrivate,
} from "@/lib/security/member-private-crypto";
import { parseMemberPrivatePayload } from "@/lib/security/member-private-validation";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function byteaToBase64(value: unknown): string {
  if (typeof value !== "string" || !/^\\x(?:[0-9a-f]{2})+$/.test(value)) {
    throw new Error("Invalid bytea returned by the database.");
  }
  return Buffer.from(value.slice(2), "hex").toString("base64");
}

function base64ToBytea(value: string): string {
  return `\\x${Buffer.from(value, "base64").toString("hex")}`;
}

async function authorizedContext(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) {
    return { response: NextResponse.json({ error: "فقط مالک یا مدیر سازمان به اطلاعات خصوصی اعضا دسترسی دارد." }, { status: 403, headers: noStore }) };
  }
  return { context };
}

type RouteContext = { params: Promise<{ memberId: string }> };

export async function GET(request: NextRequest, route: RouteContext) {
  const auth = await authorizedContext(request);
  if ("response" in auth) return auth.response;
  const { context } = auth;
  const { memberId } = await route.params;
  if (!UUID.test(memberId)) return NextResponse.json({ error: "شناسه عضو معتبر نیست." }, { status: 400, headers: noStore });

  const { data, error } = await context.supabase.rpc("get_sports_member_private_envelope", {
    p_tenant_id: context.tenantId,
    p_member_id: memberId,
  });
  if (error) {
    const forbidden = error.code === "42501";
    return NextResponse.json({ error: forbidden ? "دسترسی به پرونده عضو مجاز نیست." : "دریافت اطلاعات خصوصی عضو ناموفق بود." },
      { status: forbidden ? 403 : 500, headers: noStore });
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return NextResponse.json({ privateData: null }, { headers: noStore });

  try {
    const envelope: EncryptedMemberPrivate = {
      encrypted_payload: byteaToBase64(row.encrypted_payload),
      nonce: byteaToBase64(row.nonce),
      auth_tag: byteaToBase64(row.auth_tag),
      key_version: Number(row.key_version),
      encryption_algorithm: row.encryption_algorithm,
    };
    const privateData = decryptMemberPrivate(envelope, context.tenantId, memberId);
    return NextResponse.json({ privateData }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "کلید رمزنگاری یا داده خصوصی برای بازیابی معتبر نیست." }, { status: 503, headers: noStore });
  }
}

export async function PUT(request: NextRequest, route: RouteContext) {
  const auth = await authorizedContext(request);
  if ("response" in auth) return auth.response;
  const { context } = auth;
  const { memberId } = await route.params;
  if (!UUID.test(memberId)) return NextResponse.json({ error: "شناسه عضو معتبر نیست." }, { status: 400, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  const payload = parseMemberPrivatePayload(body);
  if (!payload) return NextResponse.json({ error: "شماره تماس یا تاریخ تولد معتبر نیست." }, { status: 400, headers: noStore });

  let encrypted: EncryptedMemberPrivate;
  try {
    encrypted = encryptMemberPrivate(payload, context.tenantId, memberId);
  } catch {
    return NextResponse.json({ error: "سرویس رمزنگاری اطلاعات خصوصی روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  const { error } = await context.supabase.rpc("upsert_sports_member_private_envelope", {
    p_tenant_id: context.tenantId,
    p_member_id: memberId,
    p_encrypted_payload: base64ToBytea(encrypted.encrypted_payload),
    p_nonce: base64ToBytea(encrypted.nonce),
    p_auth_tag: base64ToBytea(encrypted.auth_tag),
    p_key_version: encrypted.key_version,
    p_encryption_algorithm: encrypted.encryption_algorithm,
  });

  if (error) {
    const forbidden = error.code === "42501";
    return NextResponse.json({ error: forbidden ? "ثبت اطلاعات خصوصی برای این پرونده مجاز نیست." : "ثبت اطلاعات خصوصی عضو ناموفق بود." },
      { status: forbidden ? 403 : 500, headers: noStore });
  }

  return NextResponse.json({ ok: true, message: "اطلاعات خصوصی عضو به‌صورت رمز‌شده ذخیره شد." }, { headers: noStore });
}
