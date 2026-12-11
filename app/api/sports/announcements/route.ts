import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const MANAGERS = new Set(["owner", "admin", "staff"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function manager(role: string) { return MANAGERS.has(role); }
function text(value: unknown) { return typeof value === "string" ? value.trim() : ""; }

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!manager(context.role)) return NextResponse.json({ error: "اجازه مدیریت اخبار را ندارید." }, { status: 403, headers: noStore });
  const { data, error } = await context.supabase.from("sports_public_announcements")
    .select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت اخبار ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ announcements: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!manager(context.role)) return NextResponse.json({ error: "اجازه ثبت خبر را ندارید." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const title = text(input.title), summary = text(input.summary), content = text(input.body);
  const category = input.category;
  if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 || content.length < 3 || content.length > 12000 || !["news","notice","general"].includes(String(category))) {
    return NextResponse.json({ error: "عنوان، خلاصه، متن یا دسته‌بندی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_public_announcements").insert({
    tenant_id: context.tenantId, title, summary, body: content, category, created_by: context.user.id,
    starts_at: input.starts_at ? new Date(String(input.starts_at)).toISOString() : null,
    expires_at: input.expires_at ? new Date(String(input.expires_at)).toISOString() : null,
  }).select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at").single();
  if (error) return NextResponse.json({ error: "ذخیره خبر ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ announcement: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!manager(context.role)) return NextResponse.json({ error: "اجازه ویرایش و انتشار خبر را ندارید." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>, id = text(input.id);
  if (!UUID.test(id) || typeof input.is_public !== "boolean") return NextResponse.json({ error: "شناسه یا وضعیت انتشار معتبر نیست." }, { status: 400, headers: noStore });
  const update: Record<string, unknown> = {
    is_public: input.is_public,
    published_at: input.is_public ? new Date().toISOString() : null,
    published_by: input.is_public ? context.user.id : null,
  };
  if (input.title !== undefined) {
    const title=text(input.title), summary=text(input.summary), content=text(input.body);
    if (title.length < 3 || title.length > 200 || summary.length < 3 || summary.length > 500 || content.length < 3 || content.length > 12000 || !["news","notice","general"].includes(String(input.category))) {
      return NextResponse.json({ error: "اطلاعات خبر معتبر نیست." }, { status: 400, headers: noStore });
    }
    Object.assign(update, { title, summary, body: content, category: input.category });
  }
  const { data, error } = await context.supabase.from("sports_public_announcements").update(update)
    .eq("id", id).eq("tenant_id", context.tenantId)
    .select("id,title,summary,body,category,starts_at,expires_at,is_public,published_at,created_at").single();
  if (error || !data) return NextResponse.json({ error: "به‌روزرسانی خبر ناموفق بود." }, { status: 400, headers: noStore });
  return NextResponse.json({ announcement: data }, { headers: noStore });
}
