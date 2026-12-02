"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type ReadinessItem = { configured: boolean; note: string };
type Payload = { error?: string; tenant?: { name: string; slug: string; status: string; role: string }; readiness?: Record<string,ReadinessItem> };
const titles: Record<string,string> = { auth_provider:"ورود و احراز هویت", public_portal_tenant:"پیوند درگاه عمومی به سازمان", organization_units_schema:"ثبت ساختار سازمانی", correspondence_schema:"دفتر فرادادهٔ مکاتبات", assets_schema:"فهرست دارایی‌ها", dues_schema:"صورتحساب شهریه", online_payments:"درگاه پرداخت آنلاین", outbound_messaging:"ارسال پیام بیرونی", documents_storage:"ذخیره‌سازی پیوست اسناد" };

export default function SettingsReadinessPage() {
  const [memberships,setMemberships] = useState<Membership[]>([]);
  const [tenantId,setTenantId] = useState("");
  const [payload,setPayload] = useState<Payload>({});
  const [message,setMessage] = useState("");
  const [ready,setReady] = useState(false);
  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const load = useCallback(async () => {
    if (!tenantId) return;
    const response = await fetch("/api/sports/settings",{headers:{"x-tenant-id":tenantId},cache:"no-store"});
    const data = await response.json() as Payload;
    if (response.status === 401) { window.location.assign("/login?next=%2Fadmin%2Fsettings"); return; }
    if (!response.ok) throw new Error(data.error || "گرفتن وضعیت آمادگی ناموفق بود.");
    setPayload(data);
  },[tenantId]);
  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {data:{user}} = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Fsettings"); return; }
        const {data,error} = await supabase.from("sports_tenant_memberships").select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active");
        if (error) throw error;
        const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.role === "owner" || row.role === "admin");
        if (active) { setMemberships(rows); if (rows.length === 1) setTenantId(rows[0].tenant_id); if (!rows.length) setMessage("فقط مالک یا مدیر می‌تواند وضعیت آمادگی سامانه را مشاهده کند."); }
      } catch(error) { if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود."); }
      finally { if (active) setReady(true); }
    }
    void initialize(); return () => { active = false; };
  },[]);
  useEffect(() => { if (!tenantId || !selected) return; let active = true; void load().then(() => { if (active) setMessage(""); }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "بارگذاری وضعیت ناموفق بود."); }); return () => { active = false; }; },[tenantId,selected,load]);
  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی تنظیمات…</div></main>;
  return <main className="inquiry-admin" dir="rtl"><header className="inquiry-admin-header"><div><Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link><h1>تنظیمات و آمادگی سامانه</h1><p>این صفحه فقط وضعیت را می‌خواند؛ تنظیمات یا اعتبارنامه‌ها را تغییر نمی‌دهد و هیچ مقدار محرمانه‌ای نمایش نمی‌دهد.</p></div><div className="public-portal-admin-actions"><Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link><Link className="button button-quiet" href="/">مشاهده درگاه عمومی</Link></div></header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
    {payload.tenant && <div className="organization-strip"><span>سازمان فعال</span><strong>{payload.tenant.name}</strong><span className="role-chip">{payload.tenant.status} · {payload.tenant.role}</span></div>}
    {payload.readiness && <section className="inquiry-list"><div className="section-heading"><div><span className="eyebrow">READ-ONLY READINESS</span><h2>وضعیت اتصال‌ها و امکانات</h2></div><span className="status-chip">فقط مشاهده</span></div><div className="record-list">{Object.entries(payload.readiness).map(([key,item]) => <article className="record-row" key={key}><div><strong>{titles[key] ?? key} <span className={`status-chip ${item.configured ? "status-live" : "status-planned"}`}>{item.configured ? "پیکربندی‌شده / در دسترس" : "پیکربندی‌نشده"}</span></strong><small>{item.note}</small></div></article>)}</div><p className="module-note">«در دسترس» برای schema فقط به معنی پاسخ‌گویی جدول است و به معنی وجود دادهٔ رسمی یا تأیید صحت آن نیست. هیچ کلید یا مقدار محرمانه در این صفحه یا API بازگردانده نمی‌شود.</p></section>}
    {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
  </main>;
}
