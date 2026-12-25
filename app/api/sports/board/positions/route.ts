import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function manager(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return { context: null, response: NextResponse.json({ error: context.error }, { status: context.status, headers: noStore }) };
  if (!canManageMemberships(context.role)) return { context: null, response: NextResponse.json({ error: "فقط مالک یا مدیر سازمان اجازه مدیریت سمت‌ها را دارد." }, { status: 403, headers: noStore }) };
  return { context, response: null };
}

export async function GET(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const { data, error } = await result.context.supabase.from("sports_board_positions")
    .select("id,title,is_active,created_at").eq("tenant_id", result.context.tenantId)
    .order("is_active", { ascending: false }).order("title");
  if (error) return NextResponse.json({ error: "دریافت فهرست سمت‌ها ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ positions: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const title = typeof (body as Record<string, unknown>).title === "string" ? String((body as Record<string, unknown>).title).trim() : "";
  if (title.length < 2 || title.length > 100) return NextResponse.json({ error: "عنوان سمت باید بین ۲ تا ۱۰۰ نویسه باشد." }, { status: 400, headers: noStore });
  const { data, error } = await result.context.supabase.from("sports_board_positions")
    .insert({ tenant_id: result.context.tenantId, title }).select("id,title,is_active").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "این عنوان سمت قبلاً در سازمان ثبت شده است." }, { status: 409, headers: noStore });
    return NextResponse.json({ error: "تعریف سمت جدید انجام نشد." }, { status: 400, headers: noStore });
  }
  return NextResponse.json({ position: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const result = await manager(request);
  if (!result.context) return result.response!;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID.test(input.id) || typeof input.is_active !== "boolean") {
    return NextResponse.json({ error: "شناسه سمت یا وضعیت آن معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await result.context.supabase.from("sports_board_positions")
    .update({ is_active: input.is_active }).eq("id", input.id).eq("tenant_id", result.context.tenantId)
    .select("id,title,is_active").maybeSingle();
  if (error) return NextResponse.json({ error: "تغییر وضعیت سمت انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "سمت در سازمان جاری پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ position: data }, { headers: noStore });
}
