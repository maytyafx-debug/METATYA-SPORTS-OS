import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { isValidDateOnly } from "@/lib/sports/federation-directory";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function manager(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مالک یا مدیر سازمان اجازه مدیریت اعضای هیئت‌رئیسه را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase
    .from("sports_board_membership_terms")
    .select("id,member_id,position_id,position_title_snapshot,start_date,end_date,notes,is_public,created_at,sports_members!inner(full_name,sport_type,status)")
    .eq("tenant_id", result.context.tenantId)
    .order("start_date", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: "دریافت سوابق هیئت‌رئیسه ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ terms: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const memberId = typeof input.member_id === "string" ? input.member_id : "";
  const positionId = typeof input.position_id === "string" ? input.position_id : "";
  const startDate = typeof input.start_date === "string" ? input.start_date : "";
  const notes = input.notes == null || input.notes === "" ? null : input.notes;
  if (!UUID.test(memberId) || !UUID.test(positionId) || !isValidDateOnly(startDate) || (notes !== null && (typeof notes !== "string" || notes.trim().length > 1000))) {
    return NextResponse.json({ error: "شناسه عضو، سمت یا تاریخ شروع معتبر نیست." }, { status: 400, headers: noStore });
  }

  const [member, position] = await Promise.all([
    result.context.supabase.from("sports_members").select("id").eq("id", memberId).eq("tenant_id", result.context.tenantId).eq("status", "active").maybeSingle(),
    result.context.supabase.from("sports_board_positions").select("id,title").eq("id", positionId).eq("tenant_id", result.context.tenantId).eq("is_active", true).maybeSingle(),
  ]);
  if (member.error || position.error) return NextResponse.json({ error: "بررسی عضو یا سمت ناموفق بود." }, { status: 500, headers: noStore });
  if (!member.data) return NextResponse.json({ error: "عضو انتخاب‌شده در همین سازمان پیدا نشد." }, { status: 404, headers: noStore });
  if (!position.data) return NextResponse.json({ error: "سمت فعال در همین سازمان پیدا نشد." }, { status: 404, headers: noStore });

  const { data, error } = await result.context.supabase.from("sports_board_membership_terms").insert({
    tenant_id: result.context.tenantId,
    member_id: memberId,
    position_id: positionId,
    position_title_snapshot: position.data.title,
    start_date: startDate,
    notes: typeof notes === "string" ? notes.trim() || null : null,
    created_by: result.context.user.id,
  }).select("id,member_id,position_id,position_title_snapshot,start_date,end_date,notes").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "برای این عضو و سمت، دوره فعالی از قبل ثبت شده است." }, { status: 409, headers: noStore });
    return NextResponse.json({ error: "ثبت دوره مسئولیت انجام نشد." }, { status: 400, headers: noStore });
  }
  return NextResponse.json({ term: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  const updates: Record<string, string | boolean> = {};
  if ("end_date" in input) {
    if (typeof input.end_date !== "string" || !isValidDateOnly(input.end_date))
      return NextResponse.json({ error: "تاریخ پایان مسئولیت معتبر نیست." }, { status: 400, headers: noStore });
    updates.end_date = input.end_date;
  }
  if ("is_public" in input) {
    if (typeof input.is_public !== "boolean")
      return NextResponse.json({ error: "وضعیت نمایش عمومی معتبر نیست." }, { status: 400, headers: noStore });
    updates.is_public = input.is_public;
  }
  if (!UUID.test(id) || Object.keys(updates).length === 0)
    return NextResponse.json({ error: "شناسه دوره یا اطلاعات تغییر معتبر نیست." }, { status: 400, headers: noStore });

  let query = result.context.supabase.from("sports_board_membership_terms")
    .update(updates).eq("id", id).eq("tenant_id", result.context.tenantId);
  if (updates.end_date !== undefined || updates.is_public === true) query = query.is("end_date", null);
  const { data, error } = await query
    .select("id,member_id,position_id,position_title_snapshot,start_date,end_date,is_public")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر دوره مسئولیت ثبت نشد؛ تاریخ پایان باید بعد از شروع دوره باشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "دوره فعال در سازمان جاری پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ term: data }, { headers: noStore });
}
