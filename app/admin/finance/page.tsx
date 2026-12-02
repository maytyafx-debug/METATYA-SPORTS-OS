"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatExactAmount, summarizeDuesInvoices } from "@/lib/finance/dues-summary";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type Invoice = { id: string; period_label: string; amount: string | number; currency: string; status: "issued" | "paid" | "waived" | "void"; issued_at: string; due_date: string | null; paid_at: string | null; receipt_reference: string | null };
type Payload = { error?: string; invoices?: Invoice[]; tariffs?: { id: string; status: string }[] };
const labels = { issued: "صادرشده / پرداخت‌نشده", paid: "ثبت پرداخت دستی پس از تطبیق رسید", waived: "معاف‌شده", void: "باطل‌شده" } as const;

export default function FinanceSummaryPage() {
  const [memberships,setMemberships] = useState<Membership[]>([]);
  const [tenantId,setTenantId] = useState("");
  const [invoices,setInvoices] = useState<Invoice[]>([]);
  const [tariffCount,setTariffCount] = useState(0);
  const [message,setMessage] = useState("");
  const [ready,setReady] = useState(false);
  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const apiFetch = useCallback(async () => {
    if (!tenantId) return;
    const response = await fetch("/api/sports/dues",{ headers:{"x-tenant-id":tenantId},cache:"no-store" });
    const payload = await response.json() as Payload;
    if (response.status === 401) { window.location.assign("/login?next=%2Fadmin%2Ffinance"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت صورتحساب‌ها ناموفق بود.");
    setInvoices(payload.invoices ?? []); setTariffCount(payload.tariffs?.length ?? 0);
  },[tenantId]);
  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {data:{user}} = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Ffinance"); return; }
        const {data,error} = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)").eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active");
        if (error) throw error;
        const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.role === "owner" || row.role === "admin");
        if (active) { setMemberships(rows); if (rows.length === 1) setTenantId(rows[0].tenant_id); if (!rows.length) setMessage("فقط مالک یا مدیر سازمان می‌تواند خلاصهٔ مالی صورتحساب‌ها را مشاهده کند."); }
      } catch(error) { if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود."); }
      finally { if (active) setReady(true); }
    }
    void initialize(); return () => { active = false; };
  },[]);
  useEffect(() => { if (!tenantId || !selected) return; let active = true; void apiFetch().then(() => { if (active) setMessage(""); }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت خلاصه ناموفق بود."); }); return () => { active = false; }; },[tenantId,selected,apiFetch]);
  const summary = useMemo(() => summarizeDuesInvoices(invoices),[invoices]);
  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی مالی…</div></main>;
  return <main className="inquiry-admin" dir="rtl">
    <header className="inquiry-admin-header"><div><Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link><h1>خلاصه امور مالی</h1><p>فقط جمع‌بندی صورتحساب‌های شهریهٔ موجود در سامانه؛ این صفحه دفترکل، بودجه، هزینه یا حسابداری کامل نیست.</p></div><div className="public-portal-admin-actions"><Link className="button button-quiet" href="/admin/dues">مدیریت شهریه و صورتحساب</Link><Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link></div></header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
    {selected && <div className="organization-strip"><span>سازمان فعال</span><strong>{selected.sports_tenants?.name ?? "سازمان انتخاب‌شده"}</strong><span className="role-chip">نقش: {selected.role}</span></div>}
    {selected && <>
      <div className="notice">محدودیت داده: API شهریه حداکثر ۵۰۰ صورتحساب اخیر را برمی‌گرداند. «پرداخت‌شده» فقط وضعیت ثبت‌شدهٔ دستی پس از تطبیق رسید است و تأیید مستقیم بانکی یا وصول از درگاه محسوب نمی‌شود.</div>
      <section className="inquiry-list"><div className="section-heading"><div><span className="eyebrow">DUES-ONLY FINANCE SOURCE</span><h2>جمع وضعیت‌ها به تفکیک واحد پول</h2></div><span className="status-chip">{invoices.length.toLocaleString("fa-IR")} صورتحساب بارگذاری‌شده</span></div>
        <p className="module-note">تعرفه‌های دریافتی از API (حداکثر ۲۰۰) در حال حاضر {tariffCount.toLocaleString("fa-IR")} ردیف‌اند. هیچ نرخ تبدیل ارز یا اعشار ثابت فرض نشده است.</p>
        {Object.keys(summary).length ? Object.entries(summary).map(([currency,buckets]) => <div className="record-list" key={currency}><article className="record-row"><div><strong>واحد پول: {currency}</strong><small>جمع‌ها فقط از رکوردهای صورتحساب دریافتی محاسبه شده‌اند.</small></div></article>{Object.entries(buckets).map(([status,values]) => <article className="record-row" key={status}><div><strong>{labels[status as keyof typeof labels]}</strong><small>{values.count.toLocaleString("fa-IR")} صورتحساب · {formatExactAmount(values.amount)} {currency}</small></div></article>)}</div>) : <p className="empty-cell">صورتحسابی برای این سازمان دریافت نشد.</p>}
      </section>
      <section className="inquiry-list"><div className="section-heading"><div><span className="eyebrow">LATEST INVOICES</span><h2>صورتحساب‌های موجود</h2></div></div><div className="record-list">{invoices.length ? invoices.map((invoice) => <article className="record-row" key={invoice.id}><div><strong>{invoice.period_label} <span className="status-chip">{labels[invoice.status]}</span></strong><small>{formatExactAmount(String(invoice.amount))} {invoice.currency} · صدور: {new Date(invoice.issued_at).toLocaleDateString("fa-IR")} · سررسید: {invoice.due_date ?? "—"}{invoice.paid_at ? ` · ثبت پرداخت: ${new Date(invoice.paid_at).toLocaleDateString("fa-IR")}` : ""}</small>{invoice.receipt_reference && <small>شناسه رسید ثبت‌شده: {invoice.receipt_reference}</small>}</div></article>) : <p className="empty-cell">رکوردی در محدودهٔ دریافت API وجود ندارد.</p>}</div></section>
      <p className="module-note">این گزارش ledger یا صورت‌حساب بانکی نیست و درآمد وصول‌شده را تأیید نمی‌کند. درگاه پرداخت، حساب بانکی، هزینه‌ها، بودجه، تطبیق خودکار و گزارش مالی کامل پیکربندی نشده‌اند.</p>
    </>}
    {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
  </main>;
}
