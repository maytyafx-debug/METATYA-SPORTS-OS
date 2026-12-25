"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { id: string; name: string; slug: string; status: string } | null };
type Organization = { id: string; name: string; slug: string; status: string; organization_type: string; created_at: string };
const typeLabels: Record<string, string> = { province: "استان", discipline_federation: "هیئت رشته", county: "شهرستان", club: "باشگاه", organization: "واحد سازمانی" };

export default function OrganizationPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [role, setRole] = useState("");
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [type, setType] = useState("discipline_federation");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (id: string) => {
    const response = await fetch("/api/sports/organizations", { headers: { "x-tenant-id": id }, cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "دریافت ساختار ناموفق بود.");
    setOrganizations(payload.organizations ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        const stored = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id);
        const selected = rows.find((row) => row.tenant_id === stored) ?? (rows.length === 1 ? rows[0] : null);
        if (selected) setTenantId(selected.tenant_id);
        else if (!rows.length) setMessage("هیچ عضویت فعال سازمانی برای این حساب پیدا نشد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "خطای دریافت اطلاعات.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const selected = memberships.find((row) => row.tenant_id === tenantId);
    setRole(selected?.role ?? "");
    setOrganizations([]);
    if (!selected) return;
    if (selected.role !== "owner" && selected.role !== "admin") {
      setMessage("برای مشاهده ساختار زیرمجموعه، نقش مالک یا مدیر در سازمان والد لازم است.");
      return;
    }
    setMessage("");
    void load(tenantId).catch((error) => setMessage(error instanceof Error ? error.message : "دریافت ساختار ناموفق بود."));
  }, [tenantId, memberships, load]);

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ name, slug, organization_type: type }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ایجاد واحد ناموفق بود.");
      setName(""); setSlug("");
      await load(tenantId);
      setMessage("واحد سازمانی ایجاد شد؛ عضویت مالک برای ایجادکننده مستقل ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ایجاد واحد ناموفق بود."); }
    finally { setBusy(false); }
  }

  const selected = memberships.find((row) => row.tenant_id === tenantId);
  const canManage = role === "owner" || role === "admin";
  return <main className="content-area">
    <header className="section-heading">
      <div><span className="eyebrow">ORGANIZATION STRUCTURE</span><h1>مدیریت ساختار سازمانی</h1><p>سازمان والد را از عضویت‌های فعال خود انتخاب کنید.</p></div>
      <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
    </header>
    <section className="content-panel">
      <label className="field"><span>سازمان والد</span>
        <select value={tenantId} onChange={(event) => setTenantId(event.target.value)} disabled={loading || memberships.length === 0}>
          <option value="">انتخاب سازمان…</option>
          {memberships.map((row) => <option key={row.tenant_id} value={row.tenant_id}>{row.sports_tenants?.name ?? row.tenant_id} — {row.role}</option>)}
        </select>
      </label>
      {selected && <p className="module-note">شناسه: {selected.sports_tenants?.slug} · نقش شما: {role}</p>}
    </section>
    {canManage && <section className="content-panel">
      <div className="section-heading"><h2>تعریف واحد زیرمجموعه</h2><span className="status-chip">دسترسی مدیریت</span></div>
      <form className="form-grid" onSubmit={createOrganization}>
        <label className="field"><span>نام واحد</span><input required minLength={2} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>شناسه انگلیسی یکتا</span><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase())} placeholder="ilam-shooting" /></label>
        <label className="field"><span>نوع واحد</span><select value={type} onChange={(event) => setType(event.target.value)}><option value="discipline_federation">هیئت رشته</option><option value="county">شهرستان</option><option value="club">باشگاه</option><option value="organization">واحد سازمانی</option></select></label>
        <div className="form-actions"><button className="button button-primary" disabled={busy || !tenantId}>{busy ? "در حال ثبت…" : "ایجاد واحد سازمانی"}</button></div>
      </form>
    </section>}
    {selected && !canManage && <section className="content-panel"><p className="module-note">برای ایجاد واحد، نقش مالک یا مدیر در سازمان والد لازم است.</p></section>}
    <section className="content-panel">
      <div className="section-heading"><h2>واحدهای زیرمجموعه</h2><span className="status-chip">{organizations.length} واحد</span></div>
      <div className="table-wrap"><table><thead><tr><th>نام واحد</th><th>نوع</th><th>شناسه</th><th>وضعیت</th></tr></thead><tbody>
        {organizations.length ? organizations.map((item) => <tr key={item.id}><td>{item.name}</td><td>{typeLabels[item.organization_type] ?? item.organization_type}</td><td dir="ltr">{item.slug}</td><td>{item.status === "active" ? "فعال" : item.status}</td></tr>) : <tr><td colSpan={4} className="empty-cell">{tenantId ? "واحد زیرمجموعه‌ای ثبت نشده است." : "ابتدا سازمان والد را انتخاب کنید."}</td></tr>}
      </tbody></table></div>
    </section>
    {message && <p className="notice" role="status">{message}</p>}
    <p className="module-note">عضویت والد به فرزند منتقل نمی‌شود؛ هر سازمان محدوده داده و مجوز مستقل دارد.</p>
  </main>;
}
