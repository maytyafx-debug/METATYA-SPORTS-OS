import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان مجاز به مشاهده ساختار زیرمجموعه است." }, { status: 403 });

  const { data, error } = await context.supabase.rpc("sports_list_child_organizations", {
    p_parent_tenant_id: context.tenantId,
  });
  if (error) return NextResponse.json({ error: "دریافت ساختار سازمانی ناموفق بود؛ مهاجرت پایگاه داده باید اعمال شده باشد." }, { status: 503 });
  return NextResponse.json({ organizations: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canManageMemberships(context.role)) return NextResponse.json({ error: "فقط مدیر سازمان مجاز به تعریف واحد زیرمجموعه است." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "اطلاعات ارسالی معتبر نیست." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const slug = typeof input.slug === "string" ? input.slug.trim() : "";
  const organizationType = typeof input.organization_type === "string" ? input.organization_type : "";
  if (name.length < 2 || name.length > 160 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    return NextResponse.json({ error: "نام یا شناسه انگلیسی سازمان معتبر نیست." }, { status: 400 });
  }
  if (!["discipline_federation", "county", "club", "organization"].includes(organizationType)) {
    return NextResponse.json({ error: "نوع واحد سازمانی معتبر نیست." }, { status: 400 });
  }

  const { data, error } = await context.supabase.rpc("sports_create_child_organization", {
    p_parent_tenant_id: context.tenantId,
    p_name: name,
    p_slug: slug,
    p_organization_type: organizationType,
  });
  if (error) return NextResponse.json({ error: "ایجاد واحد انجام نشد؛ شناسه تکراری یا مهاجرت پایگاه داده بررسی شود." }, { status: 400 });
  return NextResponse.json({ organization: Array.isArray(data) ? data[0] : data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
