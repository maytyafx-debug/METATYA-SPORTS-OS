"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type ModuleRow = {
  key: string; title: string; description: string; routePath: string | null;
  lifecycle: string; statusLabel: string; enabled: boolean; configurable: boolean; updatedAt: string | null;
};
type Payload = { error?: string; tenantId?: string; role?: string; modules?: ModuleRow[] };

export default function ModuleManagementPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");

  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/modules", { headers: { "x-tenant-id": id }, cache: "no-store" });
    const payload = await response.json() as Payload;
    if (response.status === 401) { window.location.assign("/login?next=%2Fadmin%2Fmodules"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت وضعیت ماژول‌ها ناموفق بود.");
    setModules(payload.modules ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Fmodules"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active")
          .in("role", ["owner", "admin"]);
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        let remembered = "";
        try { remembered = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id) ?? ""; } catch {}
        const chosen = rows.find((row) => row.tenant_id === remembered) ?? (rows.length === 1 ? rows[0] : null);
        if (chosen) setTenantId(chosen.tenant_id);
        else if (!rows.length) setMessage("فقط مالک یا مدیر سازمان می‌تواند وضعیت ماژول‌ها را تغییر دهد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tenantId) { setModules([]); return; }
    let active = true;
    void load(tenantId).then(() => { if (active) setMessage(""); })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "بارگذاری ماژول‌ها ناموفق بود."); });
    return () => { active = false; };
  }, [tenantId, load]);

  async function toggle(item: ModuleRow) {
    if (!tenantId || !item.configurable || busyKey) return;
    setBusyKey(item.key); setMessage("");
    try {
      const response = await fetch("/api/modules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ moduleKey: item.key, enabled: !item.enabled }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت ماژول ثبت نشد.");
      await load(tenantId);
      setMessage(item.enabled ? "ماژول غیرفعال شد." : "ماژول برای سازمان فعال شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت ماژول ناموفق بود.");
    } finally { setBusyKey(""); }
  }

  if (loading) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;

  return <main className="inquiry-admin" dir="rtl">
    <header className="inquiry-admin-header">
      <div><Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link><h1>مدیریت و فعال‌سازی ماژول‌ها</h1><p>فعال‌سازی فقط برای ماژول‌هایی ممکن است که مسیر اجرایی و کنترل دسترسی آن‌ها در نسخه فعلی آماده شده باشد.</p></div>
      <div className="public-portal-admin-actions"><Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link></div>
    </header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
    {selected && <div className="organization-strip"><span>سازمان فعال</span><strong>{selected.sports_tenants?.name ?? "سازمان"}</strong><span className="role-chip">{selected.role}</span></div>}
    <section className="inquiry-list">
      <div className="section-heading"><div><span className="eyebrow">MODULE CONTROL</span><h2>وضعیت قابلیت‌ها</h2></div><span className="status-chip">{modules.filter((item) => item.enabled).length} فعال</span></div>
      <div className="record-list">{modules.map((item) => <article className="record-row" key={item.key}>
        <div><strong>{item.title}</strong><small>{item.description}</small><small>{item.statusLabel}</small>
          {item.routePath && item.enabled && <Link href={item.routePath} className="button button-quiet">ورود به ماژول</Link>}
        </div>
        <div className="form-actions">
          <span className={item.enabled ? "status-chip status-live" : "status-chip status-planned"}>{item.enabled ? "فعال" : item.configurable ? "آماده فعال‌سازی" : "در حال تکمیل"}</span>
          <button className={item.enabled ? "button button-quiet" : "button button-primary"} disabled={!item.configurable || Boolean(busyKey) || !tenantId} onClick={() => void toggle(item)}>
            {busyKey === item.key ? "در حال ثبت…" : item.enabled ? "غیرفعال‌سازی" : "فعال‌سازی"}
          </button>
        </div>
      </article>)}</div>
      <p className="module-note">تغییر وضعیت در تنظیمات همان سازمان ذخیره می‌شود. فعال بودن ماژول به معنی وجود دادهٔ عمومی یا تکمیل اتصال‌های بیرونی نیست؛ دسترسی هر عملیات همچنان در API کنترل می‌شود.</p>
    </section>
    {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
  </main>;
}
