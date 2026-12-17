"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type Report = {
  period: { from: string | null; to: string | null };
  generated_at: string;
  totals: { members: number; events: number; results: number; facilities: number; bookings: number };
  bookings_by_status: { pending: number; approved: number; rejected: number; cancelled: number };
};
const reportRoles = new Set(["owner", "admin", "staff"]);

export default function ReportsPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const role = memberships.find(m => m.tenant_id === tenantId)?.role ?? "";

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const { data, error } = await supabase.from("sports_tenant_memberships")
        .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
        .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active").eq("sports_tenants.slug", "ilam-shooting");
      if (error) { if (active) setMessage("دریافت عضویت سازمانی ناموفق بود."); return; }
      const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.sports_tenants?.slug === "ilam-shooting");
      if (active) { setMemberships(rows); if (rows.length === 1) setTenantId(rows[0].tenant_id); if (!rows.length) setMessage("این حساب عضویت فعالی در هیئت تیراندازی استان ایلام ندارد."); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  async function fetchReport(format: "json" | "csv" = "json") {
    if (!tenantId) throw new Error("ابتدا دسترسی فعال هیئت تیراندازی استان ایلام را بررسی کنید.");
    const query = new URLSearchParams({ format });
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    const response = await fetch("/api/sports/reports?" + query.toString(), {
      headers: { "x-tenant-id": tenantId }, cache: "no-store",
    });
    if (response.status === 401) { router.replace("/login"); throw new Error("برای ادامه وارد حساب شوید."); }
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "دریافت گزارش ناموفق بود.");
    }
    return response;
  }

  async function generate() {
    setBusy(true); setMessage("");
    try { const response = await fetchReport(); const payload = await response.json(); setReport(payload.report); }
    catch (e) { setMessage(e instanceof Error ? e.message : "تهیه گزارش ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function exportCsv() {
    setBusy(true); setMessage("");
    try {
      const response = await fetchReport("csv");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "sports-report.csv"; anchor.click();
      URL.revokeObjectURL(url);
      setMessage("فایل گزارش آماده شد.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "خروجی گزارش ناموفق بود."); }
    finally { setBusy(false); }
  }

  return <main className="content-area" style={{ maxWidth: 1100, margin: "0 auto", padding: 24 }}>
    <header className="section-heading"><div><span className="eyebrow">MANAGEMENT REPORTING</span><h1>گزارش‌گیری و تحلیل عملکرد</h1><p>گزارش تجمیعی اعضا، رویدادها، نتایج، سالن‌ها و درخواست‌های رزرو</p></div><Link className="button button-quiet" href="/staff">بازگشت به پنل کارکنان</Link></header>
    {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={e => { setTenantId(e.target.value); setReport(null); }}><option value="">انتخاب سازمان</option>{memberships.map(m => <option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name ?? m.tenant_id}</option>)}</select></label>}
    {tenantId && <>
      {!reportRoles.has(role) ? <div className="notice">نقش فعلی شما مجوز مشاهده گزارش‌های مدیریتی را ندارد.</div> : <>
        <section className="content-panel"><h2>فیلتر گزارش</h2><div className="form-grid">
          <label className="field"><span>از تاریخ</span><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field"><span>تا تاریخ</span><input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
          <div className="form-actions"><button className="button button-primary" disabled={busy} onClick={() => void generate()}>تهیه گزارش</button><button className="button button-quiet" disabled={busy} onClick={() => void exportCsv()}>خروجی CSV</button></div>
        </div></section>
        {report && <>
          <section className="stats-grid">
            <article className="stat-card"><span>اعضای ثبت‌شده</span><strong>{report.totals.members.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>رویدادها</span><strong>{report.totals.events.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>نتایج</span><strong>{report.totals.results.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>سالن‌ها و اماکن</span><strong>{report.totals.facilities.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>درخواست‌های رزرو</span><strong>{report.totals.bookings.toLocaleString("fa-IR")}</strong></article>
          </section>
          <section className="content-panel"><h2>وضعیت درخواست‌های رزرو</h2><div className="stats-grid">
            <article className="stat-card"><span>در انتظار بررسی</span><strong>{report.bookings_by_status.pending.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>تأییدشده</span><strong>{report.bookings_by_status.approved.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>ردشده</span><strong>{report.bookings_by_status.rejected.toLocaleString("fa-IR")}</strong></article>
            <article className="stat-card"><span>لغوشده</span><strong>{report.bookings_by_status.cancelled.toLocaleString("fa-IR")}</strong></article>
          </div><p className="module-note">زمان تولید: {new Date(report.generated_at).toLocaleString("fa-IR")}. گزارش شامل آمار تجمیعی است و اطلاعات شخصی ورزشکاران را صادر نمی‌کند.</p></section>
        </>}
      </>}
    </>}
    {message && <div className="notice" role="status">{message}</div>}
  </main>;
}
