import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان می‌تواند تصویر پروفایل را ثبت کند." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const memberId = typeof input.member_id === "string" ? input.member_id : "";
  const path = typeof input.path === "string" ? input.path : "";
  const expectedPrefix = `${context.tenantId}/${memberId}/`;
  if (!UUID.test(memberId) || !path.startsWith(expectedPrefix) ||
      !new RegExp(`^${context.tenantId}/${memberId}/[A-Za-z0-9-]+\\.(jpg|jpeg|png|webp|avif)$`, "i").test(path)) {
    return NextResponse.json({ error: "مسیر تصویر معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data: member, error: memberError } = await context.supabase.from("sports_members")
    .select("id").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی عضو ناموفق بود." }, { status: 500, headers: noStore });
  if (!member) return NextResponse.json({ error: "عضو در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  const { data, error } = await context.supabase.from("sports_members")
    .update({ profile_photo_path: path, profile_photo_public_consent: true }).eq("id", memberId).eq("tenant_id", context.tenantId)
    .select("id,profile_photo_path").single();
  if (error) return NextResponse.json({ error: "ثبت تصویر پروفایل انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ member: data }, { headers: noStore });
}
