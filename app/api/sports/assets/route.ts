import { NextRequest, NextResponse } from "next/server";
import { isOneOf, optionalText, positiveInteger, requiredText, UUID_PATTERN } from "@/lib/admin-support/validation";
import { canArchiveAssets, canCreateAssets, canReadAssets, canUpdateAssets } from "@/lib/tenancy/permissions";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const statuses = ["active","maintenance","archived"] as const;
const fields = "id,tenant_id,name,asset_tag,category,quantity,location_label,description,status,created_at,updated_at,archived_at";

function managerError(message: string) { return NextResponse.json({ error: message }, { status: 403, headers: noStore }); }

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canReadAssets(context.role)) return managerError("دسترسی مشاهده فهرست اموال برای این نقش فعال نیست.");
  const { data, error } = await context.supabase.from("sports_assets").select(fields)
    .eq("tenant_id", context.tenantId).order("name").limit(1000);
  if (error) return NextResponse.json({ error: "دریافت فهرست اموال ناموفق بود؛ schema یا دسترسی را بررسی کنید." }, { status: 503, headers: noStore });
  return NextResponse.json({ assets: data ?? [] }, { headers: noStore });
}

function parseAsset(input: Record<string, unknown>) {
  const name = requiredText(input.name, 2, 180);
  const assetTag = optionalText(input.asset_tag, 100);
  const category = optionalText(input.category, 100);
  const quantity = positiveInteger(input.quantity);
  const location = optionalText(input.location_label, 180);
  const description = optionalText(input.description, 2000);
  if (!name || assetTag === undefined || category === undefined || quantity === undefined || location === undefined || description === undefined) return null;
  return { name, asset_tag: assetTag, category, quantity, location_label: location, description };
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canCreateAssets(context.role)) return managerError("ثبت دارایی فقط برای نقش‌های مجاز سازمان فعال است.");
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const parsed = parseAsset(raw as Record<string, unknown>);
  if (!parsed) return NextResponse.json({ error: "نام، تعداد یا مشخصات دارایی معتبر نیست." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_assets").insert({ tenant_id: context.tenantId, ...parsed })
    .select(fields).single();
  if (error || !data) return NextResponse.json({ error: error?.code === "23505" ? "این شناسه دارایی قبلاً ثبت شده است." : "ثبت دارایی انجام نشد." }, { status: error?.code === "42501" ? 403 : error?.code === "23505" ? 409 : 400, headers: noStore });
  return NextResponse.json({ asset: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID_PATTERN.test(input.id) || !["update","status"].includes(String(input.action))) return NextResponse.json({ error: "شناسه یا عملیات معتبر نیست." }, { status: 400, headers: noStore });
  const reason = requiredText(input.change_reason, 5, 500);
  if (!reason) return NextResponse.json({ error: "برای هر تغییر، دلیل حداقل ۵ نویسه‌ای لازم است." }, { status: 400, headers: noStore });
  const { data: current, error: currentError } = await context.supabase.from("sports_assets").select("id,status")
    .eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentError) return NextResponse.json({ error: "دریافت دارایی ناموفق بود." }, { status: 500, headers: noStore });
  if (!current) return NextResponse.json({ error: "دارایی در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });

  let update: Record<string, unknown> = { change_reason: reason };
  if (input.action === "update") {
    if (!canUpdateAssets(context.role)) return managerError("ویرایش دارایی برای این نقش فعال نیست.");
    const parsed = parseAsset(input);
    if (!parsed) return NextResponse.json({ error: "نام، تعداد یا مشخصات دارایی معتبر نیست." }, { status: 400, headers: noStore });
    update = { ...update, ...parsed };
  } else {
    if (!canArchiveAssets(context.role) || !isOneOf(input.status, statuses)) return managerError("تغییر وضعیت دارایی فقط برای مالک یا مدیر مجاز است.");
    if ((input.status === "archived" && current.status === "archived") || (input.status !== "archived" && current.status === "archived" && input.status === "maintenance")) {
      return NextResponse.json({ error: "برای بازگردانی، ابتدا وضعیت فعال را انتخاب کنید." }, { status: 409, headers: noStore });
    }
    update.status = input.status;
  }
  const { data, error } = await context.supabase.from("sports_assets").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId).select(fields).maybeSingle();
  if (error || !data) return NextResponse.json({ error: error?.code === "23505" ? "این شناسه دارایی قبلاً ثبت شده است." : "ذخیره تغییر دارایی انجام نشد." }, { status: error?.code === "42501" ? 403 : error?.code === "23505" ? 409 : 400, headers: noStore });
  return NextResponse.json({ asset: data }, { headers: noStore });
}
