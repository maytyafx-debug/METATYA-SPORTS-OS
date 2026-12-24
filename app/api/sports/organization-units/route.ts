import { NextRequest, NextResponse } from "next/server";
import { canManageOrganization, canReadOrganization } from "@/lib/tenancy/permissions";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { optionalText, requiredText, UUID_PATTERN } from "@/lib/admin-support/validation";

const noStore = { "Cache-Control": "private, no-store" };
const fields = "id,tenant_id,parent_unit_id,name,unit_type,description,status,created_at,updated_at,archived_at";

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canReadOrganization(context.role)) return NextResponse.json({ error: "دسترسی مشاهده ساختار سازمانی برای این نقش فعال نیست." }, { status: 403, headers: noStore });
  const { data, error } = await context.supabase.from("sports_organization_units")
    .select(fields).eq("tenant_id", context.tenantId).order("name");
  if (error) return NextResponse.json({ error: "دریافت واحدهای سازمانی ناموفق بود؛ وضعیت schema را در صفحه تنظیمات بررسی کنید." }, { status: 503, headers: noStore });
  return NextResponse.json({ units: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageOrganization(context.role)) return NextResponse.json({ error: "ثبت واحد سازمانی فقط برای مالک یا مدیر مجاز است." }, { status: 403, headers: noStore });
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = raw as Record<string, unknown>;
  const name = requiredText(input.name, 2, 160);
  const unitType = requiredText(input.unit_type, 2, 80);
  const description = optionalText(input.description, 2000);
  const parentId = input.parent_unit_id == null || input.parent_unit_id === "" ? null : input.parent_unit_id;
  if (!name || !unitType || description === undefined || (parentId !== null && (typeof parentId !== "string" || !UUID_PATTERN.test(parentId)))) {
    return NextResponse.json({ error: "نام، نوع واحد یا واحد بالادست معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (parentId) {
    const { data: parent, error } = await context.supabase.from("sports_organization_units")
      .select("id").eq("id", parentId).eq("tenant_id", context.tenantId).eq("status", "active").maybeSingle();
    if (error || !parent) return NextResponse.json({ error: "واحد بالادست باید فعال و متعلق به همین سازمان باشد." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_organization_units").insert({
    tenant_id: context.tenantId, parent_unit_id: parentId, name, unit_type: unitType, description,
  }).select(fields).single();
  if (error || !data) return NextResponse.json({ error: "ثبت واحد انجام نشد؛ چرخه والد/فرزند یا دسترسی را بررسی کنید." }, { status: error?.code === "42501" ? 403 : 400, headers: noStore });
  return NextResponse.json({ unit: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageOrganization(context.role)) return NextResponse.json({ error: "ویرایش و بایگانی ساختار فقط برای مالک یا مدیر مجاز است." }, { status: 403, headers: noStore });
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== "string" || !UUID_PATTERN.test(input.id) || !["update","archive","restore"].includes(String(input.action))) {
    return NextResponse.json({ error: "شناسه یا عملیات معتبر نیست." }, { status: 400, headers: noStore });
  }
  const reason = requiredText(input.change_reason, 5, 500);
  if (!reason) return NextResponse.json({ error: "برای نگهداری سابقه، دلیل حداقل ۵ نویسه‌ای لازم است." }, { status: 400, headers: noStore });
  const { data: current, error: currentError } = await context.supabase.from("sports_organization_units")
    .select("id,status").eq("id", input.id).eq("tenant_id", context.tenantId).maybeSingle();
  if (currentError) return NextResponse.json({ error: "دریافت پرونده واحد ناموفق بود." }, { status: 500, headers: noStore });
  if (!current) return NextResponse.json({ error: "واحد در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  if ((input.action === "archive" && current.status === "archived") || (input.action === "restore" && current.status !== "archived")) {
    return NextResponse.json({ error: "وضعیت فعلی با این عملیات سازگار نیست." }, { status: 409, headers: noStore });
  }

  let update: Record<string, unknown> = { change_reason: reason };
  if (input.action === "archive") update.status = "archived";
  if (input.action === "restore") update.status = "active";
  if (input.action === "update") {
    const name = requiredText(input.name, 2, 160);
    const unitType = requiredText(input.unit_type, 2, 80);
    const description = optionalText(input.description, 2000);
    const parentId = input.parent_unit_id == null || input.parent_unit_id === "" ? null : input.parent_unit_id;
    if (!name || !unitType || description === undefined || (parentId !== null && (typeof parentId !== "string" || !UUID_PATTERN.test(parentId) || parentId === input.id))) {
      return NextResponse.json({ error: "نام، نوع واحد یا واحد بالادست معتبر نیست." }, { status: 400, headers: noStore });
    }
    if (parentId) {
      const { data: parent, error } = await context.supabase.from("sports_organization_units")
        .select("id").eq("id", parentId).eq("tenant_id", context.tenantId).eq("status", "active").maybeSingle();
      if (error || !parent) return NextResponse.json({ error: "واحد بالادست باید فعال و متعلق به همین سازمان باشد." }, { status: 400, headers: noStore });

      // Walk upward from the proposed parent. A descendant of the edited unit
      // must never become its parent, otherwise the organization tree becomes cyclic.
      const { data: hierarchy, error: hierarchyError } = await context.supabase
        .from("sports_organization_units")
        .select("id,parent_unit_id")
        .eq("tenant_id", context.tenantId);
      if (hierarchyError || !hierarchy) {
        return NextResponse.json({ error: "بررسی زنجیره والد/فرزند ناموفق بود؛ تغییر ذخیره نشد." }, { status: 503, headers: noStore });
      }
      const parentById = new Map<string, string | null>();
      for (const row of hierarchy) {
        parentById.set(row.id as string, (row.parent_unit_id as string | null) ?? null);
      }
      const visited = new Set<string>();
      let cursor: string | null = parentId;
      while (cursor) {
        if (cursor === input.id) {
          return NextResponse.json({ error: "واحد انتخاب‌شده از زیرمجموعه‌های همین واحد است و نمی‌تواند والد آن شود." }, { status: 409, headers: noStore });
        }
        if (visited.has(cursor)) {
          return NextResponse.json({ error: "در زنجیره سازمانی موجود حلقه شناسایی شد؛ ابتدا ساختار را بررسی کنید." }, { status: 409, headers: noStore });
        }
        visited.add(cursor);
        cursor = parentById.get(cursor) ?? null;
      }
    }
    update = { ...update, parent_unit_id: parentId, name, unit_type: unitType, description };
  }
  const { data, error } = await context.supabase.from("sports_organization_units").update(update)
    .eq("id", input.id).eq("tenant_id", context.tenantId).select(fields).maybeSingle();
  if (error || !data) return NextResponse.json({ error: "ذخیره تغییر انجام نشد؛ واحد بالادست فعال باشد و فرزندان پیش از والد بایگانی شوند." }, { status: error?.code === "42501" ? 403 : 400, headers: noStore });
  return NextResponse.json({ unit: data }, { headers: noStore });
}
