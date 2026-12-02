import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }

  const [catalogueResult, aliasesResult] = await Promise.all([
    context.supabase
      .from("sports_catalogue")
      .select("id,code,name_fa,name_en,kind,parent_id,sort_order")
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .order("name_fa", { ascending: true }),
    context.supabase
      .from("sports_catalogue_aliases")
      .select("catalogue_id,alias_display"),
  ]);

  if (catalogueResult.error || aliasesResult.error) {
    return NextResponse.json({ error: "دریافت فهرست مرجع رشته‌های ورزشی ممکن نیست." }, { status: 503, headers: noStore });
  }

  const aliasesById = new Map<string, string[]>();
  for (const alias of aliasesResult.data ?? []) {
    const current = aliasesById.get(alias.catalogue_id) ?? [];
    current.push(alias.alias_display);
    aliasesById.set(alias.catalogue_id, current);
  }

  return NextResponse.json({
    catalogue: (catalogueResult.data ?? []).map((item) => ({
      ...item,
      aliases: aliasesById.get(item.id) ?? [],
    })),
  }, { headers: noStore });
}
