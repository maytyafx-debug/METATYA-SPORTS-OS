import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isManager = (role: string) => role === "owner" || role === "admin";

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه مشاهده سابقه ادغام را دارد." }, { status: 403, headers: noStore });
  const { data: merges, error } = await context.supabase.from("sports_member_record_merges")
    .select("id,source_member_id,canonical_member_id,reason,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "دریافت سابقه ادغام پرونده‌ها ناموفق بود." }, { status: 500, headers: noStore });
  const ids = [...new Set((merges ?? []).flatMap((row) => [row.source_member_id, row.canonical_member_id]))];
  const { data: members, error: membersError } = ids.length
    ? await context.supabase.from("sports_members").select("id,full_name,membership_number").eq("tenant_id", context.tenantId).in("id", ids)
    : { data: [], error: null };
  if (membersError) return NextResponse.json({ error: "بازیابی نام پرونده‌های ادغام‌شده ناموفق بود." }, { status: 500, headers: noStore });
  const byId = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json({
    merges: (merges ?? []).map((row) => ({
      ...row,
      source_name: byId.get(row.source_member_id)?.full_name ?? "پرونده بایگانی‌شده",
      canonical_name: byId.get(row.canonical_member_id)?.full_name ?? "پرونده مرجع",
    })),
  }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!isManager(context.role)) return NextResponse.json({ error: "فقط مدیر یا مالک سازمان اجازه بررسی و ادغام پرونده‌ها را دارد." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;

  if (input.action === "candidates") {
    const fullName = typeof input.full_name === "string" ? input.full_name.trim() : "";
    const nationalId = typeof input.national_id === "string" ? input.national_id.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) : null;
    if (fullName.length < 2 || fullName.length > 150 || (nationalId && !/^\d{10}$/.test(nationalId))) {
      return NextResponse.json({ error: "نام یا کد ملی معتبر نیست." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.rpc("find_sports_member_duplicate_candidates", {
      p_tenant_id: context.tenantId,
      p_full_name: fullName,
      p_national_id: nationalId || null,
    });
    if (error) return NextResponse.json({ error: error.message?.includes("checksum") ? "کد ملی از نظر رقم کنترل معتبر نیست." : "جست‌وجوی پرونده‌های مشابه انجام نشد." }, { status: 400, headers: noStore });
    return NextResponse.json({ candidates: data ?? [] }, { headers: noStore });
  }

  if (input.action === "merge") {
    const sourceId = typeof input.source_member_id === "string" ? input.source_member_id : "";
    const canonicalId = typeof input.canonical_member_id === "string" ? input.canonical_member_id : "";
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (!UUID.test(sourceId) || !UUID.test(canonicalId) || sourceId === canonicalId || reason.length < 8 || reason.length > 1000) {
      return NextResponse.json({ error: "پرونده مبدأ، پرونده مرجع و دلیل مستند ادغام الزامی است." }, { status: 400, headers: noStore });
    }
    const { data, error } = await context.supabase.rpc("merge_sports_member_records", {
      p_tenant_id: context.tenantId,
      p_source_member_id: sourceId,
      p_canonical_member_id: canonicalId,
      p_reason: reason,
    });
    if (error) {
      const message = error.message ?? "";
      const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409;
      const userMessage = message.includes("approved national ID")
        ? "برای هر دو پرونده باید مدرک ملی با وضعیت تأییدشده وجود داشته باشد."
        : message.includes("same valid national ID")
          ? "شناسه هویتی معتبر دو پرونده یکسان نیست؛ ادغام انجام نشد."
          : message.includes("both records have")
            ? "هر دو پرونده در یک نقش تخصصی سابقه دارند؛ ابتدا تعارض همان نقش باید بررسی شود."
            : message.includes("already merged")
              ? "یکی از پرونده‌ها قبلاً ادغام شده است."
              : "ادغام انجام نشد؛ هیچ ارتباطی جابه‌جا نشده است.";
      return NextResponse.json({ error: userMessage }, { status, headers: noStore });
    }
    return NextResponse.json({ merge: data }, { headers: noStore });
  }

  return NextResponse.json({ error: "نوع عملیات معتبر نیست." }, { status: 400, headers: noStore });
}
