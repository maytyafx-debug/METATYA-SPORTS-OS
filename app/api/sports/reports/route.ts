import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { isValidDateOnly } from "@/lib/sports/federation-directory";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canReadReports } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canReadReports(context.role)) return NextResponse.json({ error: "دسترسی گزارش‌گیری برای نقش شما فعال نیست." }, { status: 403, headers: noStore });

  let reportDb: ReturnType<typeof createSupabaseAdminClient>;
  try { reportDb = createSupabaseAdminClient(); } catch { return NextResponse.json({ error: "سرویس امن گزارش‌گیری روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore }); }
  const params = request.nextUrl.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isValidDateOnly(from) || !isValidDateOnly(to) || (from && to && from > to)) {
    return NextResponse.json({ error: "بازه تاریخ گزارش معتبر نیست." }, { status: 400, headers: noStore });
  }
  const fromIso = from ? new Date(from + "T00:00:00.000Z").toISOString() : null;
  const toIso = to ? new Date(to + "T23:59:59.999Z").toISOString() : null;

  let events = reportDb.from("sports_events").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId);
  let results = reportDb.from("sports_results").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId);
  let memberQuery = reportDb.from("sports_members").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId);
  let bookings = reportDb.from("sports_facility_bookings").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId);
  if (fromIso) {
    events = events.gte("event_date", fromIso);
    results = results.gte("created_at", fromIso);
    memberQuery = memberQuery.gte("created_at", fromIso);
    bookings = bookings.gte("starts_at", fromIso);
  }
  if (toIso) {
    events = events.lte("event_date", toIso);
    results = results.lte("created_at", toIso);
    memberQuery = memberQuery.lte("created_at", toIso);
    bookings = bookings.lte("starts_at", toIso);
  }

  const [memberCount, eventCount, resultCount, facilities, bookingCount, pending, approved, rejected, cancelled] = await Promise.all([
    memberQuery,
    events, results,
    reportDb.from("sports_facilities").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId),
    bookings,
    reportDb.from("sports_facility_bookings").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId).eq("status", "pending").gte("starts_at", fromIso ?? "1900-01-01T00:00:00.000Z").lte("starts_at", toIso ?? "2999-12-31T23:59:59.999Z"),
    reportDb.from("sports_facility_bookings").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId).eq("status", "approved").gte("starts_at", fromIso ?? "1900-01-01T00:00:00.000Z").lte("starts_at", toIso ?? "2999-12-31T23:59:59.999Z"),
    reportDb.from("sports_facility_bookings").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId).eq("status", "rejected").gte("starts_at", fromIso ?? "1900-01-01T00:00:00.000Z").lte("starts_at", toIso ?? "2999-12-31T23:59:59.999Z"),
    reportDb.from("sports_facility_bookings").select("id", { count: "exact", head: true }).eq("tenant_id", context.tenantId).eq("status", "cancelled").gte("starts_at", fromIso ?? "1900-01-01T00:00:00.000Z").lte("starts_at", toIso ?? "2999-12-31T23:59:59.999Z"),
  ]);

  const errors = [memberCount, eventCount, resultCount, facilities, bookingCount, pending, approved, rejected, cancelled].filter(item => item.error);
  if (errors.length) return NextResponse.json({ error: "تهیه گزارش کامل نشد." }, { status: 500, headers: noStore });

  const report = {
    tenant_id: context.tenantId,
    period: { from, to },
    generated_at: new Date().toISOString(),
    totals: {
      members: memberCount.count ?? 0,
      events: eventCount.count ?? 0,
      results: resultCount.count ?? 0,
      facilities: facilities.count ?? 0,
      bookings: bookingCount.count ?? 0,
    },
    bookings_by_status: {
      pending: pending.count ?? 0,
      approved: approved.count ?? 0,
      rejected: rejected.count ?? 0,
      cancelled: cancelled.count ?? 0,
    },
  };

  if (params.get("format") === "csv") {
    const rows = [
      ["section", "metric", "count"],
      ["totals", "members", report.totals.members],
      ["totals", "events", report.totals.events],
      ["totals", "results", report.totals.results],
      ["totals", "facilities", report.totals.facilities],
      ["totals", "bookings", report.totals.bookings],
      ...Object.entries(report.bookings_by_status).map(([key, value]) => ["bookings_by_status", key, value]),
    ];
    const csv = "\uFEFF" + rows.map(row => row.join(",")).join("\r\n");
    return new NextResponse(csv, { headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="sports-report.csv"' } });
  }

  return NextResponse.json({ report }, { headers: noStore });
}
