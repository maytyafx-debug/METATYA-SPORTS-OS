import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GENDERS = new Set(["female", "male", "unspecified"]);
const STATUSES = new Set(["pending", "active", "inactive", "suspended", "expired"]);

async function manager(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  }
  if (!canManageMemberships(context.role)) {
    return { context: null, response: NextResponse.json({ error: "فقط مالک یا مدیر سازمان اجازه مدیریت نقش ورزشکار را دارد." }, { status: 403, headers: noStore }) };
  }
  return { context, response: null };
}

function textValue(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) return undefined;
  return value.trim() || null;
}

function validGender(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" && GENDERS.has(value) ? value : undefined;
}

function validStatus(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" && STATUSES.has(value) ? value : undefined;
}

const fields = "id,tenant_id,member_id,athlete_code,gender,membership_status,created_at,updated_at,sports_members!inner(full_name,sport_type,status,merged_into_member_id)";

export async function GET(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase
    .from("sports_athlete_profiles")
    .select(fields)
    .eq("tenant_id", result.context.tenantId)
    .is("sports_members.merged_into_member_id", null)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: "دریافت پرونده‌های ورزشکاران ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ profiles: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = typeof input.member_id === "string" ? input.member_id : "";
  const athleteCode = textValue(input.athlete_code, 80);
  const gender = validGender(input.gender);
  const membershipStatus = input.membership_status === undefined ? "active" : validStatus(input.membership_status);
  if (!UUID.test(memberId) || athleteCode === undefined || gender === undefined || typeof membershipStatus !== "string") {
    return NextResponse.json({ error: "پرونده مرجع، کد ورزشکار یا جنسیت معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data: member, error: memberError } = await result.context.supabase
    .from("sports_members")
    .select("id,status")
    .eq("id", memberId)
    .eq("tenant_id", result.context.tenantId)
    .is("merged_into_member_id", null)
    .maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده مرجع ناموفق بود." }, { status: 500, headers: noStore });
  if (!member) return NextResponse.json({ error: "پرونده مرجع در سازمان جاری پیدا نشد." }, { status: 404, headers: noStore });
  if (member.status !== "active") return NextResponse.json({ error: "افزودن نقش ورزشکار فقط به پرونده فعال مجاز است." }, { status: 409, headers: noStore });

  const { data, error } = await result.context.supabase
    .from("sports_athlete_profiles")
    .insert({
      tenant_id: result.context.tenantId,
      member_id: member.id,
      athlete_code: athleteCode,
      gender,
      membership_status: membershipStatus,
    })
    .select(fields)
    .single();
  if (error) {
    return NextResponse.json({
      error: error.code === "23505" ? "این شخص قبلاً نقش ورزشکار دارد؛ همان پرونده را ویرایش کنید." : "ثبت نقش ورزشکار انجام نشد.",
    }, { status: error.code === "23505" ? 409 : 400, headers: noStore });
  }
  return NextResponse.json({ profile: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  const athleteCode = textValue(input.athlete_code, 80);
  const gender = validGender(input.gender);
  const membershipStatus = validStatus(input.membership_status);
  if (!UUID.test(id) || athleteCode === undefined || gender === undefined || membershipStatus === undefined) {
    return NextResponse.json({ error: "شناسه یا مشخصات نقش ورزشکار معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await result.context.supabase
    .from("sports_athlete_profiles")
    .update({
      athlete_code: athleteCode,
      gender,
      ...(membershipStatus ? { membership_status: membershipStatus } : {}),
    })
    .eq("id", id)
    .eq("tenant_id", result.context.tenantId)
    .select(fields)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.code === "23505" ? "کد ورزشکار تکراری است." : "ویرایش نقش ورزشکار ناموفق بود." }, { status: error.code === "23505" ? 409 : 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "پرونده ورزشکار در سازمان جاری پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ profile: data }, { headers: noStore });
}
