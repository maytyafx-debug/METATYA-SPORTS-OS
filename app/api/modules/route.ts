
import { NextRequest, NextResponse } from "next/server";
import {
  canActivateSportsModule,
  getSportsModule,
  SPORTS_MODULES,
} from "@/lib/platform/module-registry";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);

  if (!context.ok) {
    return NextResponse.json(
      { error: context.error },
      { status: context.status },
    );
  }

  const { data, error } = await context.supabase
    .from("sports_tenant_modules")
    .select("module_key,enabled,updated_at")
    .eq("tenant_id", context.tenantId);

  if (error) {
    return NextResponse.json(
      {
        error:
          "دریافت وضعیت ماژول‌ها ممکن نشد. پس از اعمال مهاجرت دوباره تلاش کنید.",
      },
      {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }

  const overrides = new Map(
    (data ?? []).map((row) => [row.module_key, row]),
  );

  const modules = SPORTS_MODULES.map((entry) => {
    const override = overrides.get(entry.key);

    const routePath =
      "routePath" in entry && typeof entry.routePath === "string"
        ? entry.routePath
        : null;

    const configurable = canActivateSportsModule(entry);

    return {
      key: entry.key,
      title: entry.title,
      description: entry.description,
      routePath,
      lifecycle: entry.lifecycle,
      statusLabel: entry.statusLabel,
      enabled: Boolean(override?.enabled) && configurable,
      configurable,
      updatedAt: override?.updated_at ?? null,
    };
  });

  return NextResponse.json(
    {
      tenantId: context.tenantId,
      role: context.role,
      modules,
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);

  if (!context.ok) {
    return NextResponse.json(
      { error: context.error },
      { status: context.status },
    );
  }

  if (context.role !== "owner" && context.role !== "admin") {
    return NextResponse.json(
      { error: "فقط مدیر سازمان مجاز به تغییر وضعیت ماژول‌هاست." },
      { status: 403 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "بدنه درخواست معتبر نیست." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "ساختار درخواست معتبر نیست." },
      { status: 400 },
    );
  }

  const { moduleKey, enabled } = body as {
    moduleKey?: unknown;
    enabled?: unknown;
  };

  if (
    typeof moduleKey !== "string" ||
    typeof enabled !== "boolean"
  ) {
    return NextResponse.json(
      { error: "شناسه ماژول و وضعیت فعال‌سازی الزامی است." },
      { status: 400 },
    );
  }

  const entry = getSportsModule(moduleKey);

  if (!entry) {
    return NextResponse.json(
      { error: "ماژول شناخته‌شده نیست." },
      { status: 404 },
    );
  }

  if (enabled && !canActivateSportsModule(entry)) {
    return NextResponse.json(
      {
        error:
          "این ماژول هنوز از دروازه‌های پذیرش عبور نکرده و قابل فعال‌سازی نیست.",
        lifecycle: entry.lifecycle,
      },
      { status: 409 },
    );
  }

  const { error } = await context.supabase
    .from("sports_tenant_modules")
    .upsert(
      {
        tenant_id: context.tenantId,
        module_key: entry.key,
        enabled,
        updated_by: context.user.id,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "tenant_id,module_key",
      },
    );

  if (error) {
    return NextResponse.json(
      { error: "ثبت تنظیمات ماژول ناموفق بود." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      moduleKey: entry.key,
      enabled,
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

