"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants: { id: string; name: string; slug: string; status: string; parent_tenant_id: string | null } | null;
};
type Organization = { id: string; name: string; slug: string; status: string; organization_type: string; created_at: string };
const typeLabels: Record<string, string> = { province: "استان", discipline_federation: "هیئت رشته", county: "شهرستان", club: "باشگاه", organization: "واحد سازمانی" };

export default function OrganizationPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [role, setRole] = useState("");
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [parentName, setParentName] = useState("");
  const [parentStatus, setParentStatus] = useState<"active" | "suspended">("active");
  const [childName, setChildName] = useState("");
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
          .select("tenant_id,role,sports_tenants!inner(id,name,slug,status,parent_tenant_id)")
          .eq("user_id", user.id).eq("status", "active");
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
    setParentName(selected?.sports_tenants?.name ?? "");
    setParentStatus(selected?.sports_tenants?.status === "suspended" ? "suspended" : "active");
    setOrganizations([]);
    if (!selected) return;
    if (selected.sports_tenants?.status !== "active") {
      setMessage("این سازمان غیرفعال است. مالک اصلی می‌تواند آن را دوباره فعال کند.");
      return;
    }
    if (selected.role !== "owner" && selected.role !== "admin") {
      setMessage("برای مشاهده ساختار زیرمجموعه، نقش مالک یا مدیر در سازمان والد لازم است.");
      return;
    }
    setMessage("");
    void load(tenantId).catch((error) => setMessage(error instanceof Error ? error.message : "دریافت ساختار ناموفق بود."));
  }, [tenantId, memberships, load]);

  async function updateParentOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !rootOwner) return;
    if (parentStatus === "suspended" && selected?.sports_tenants?.status === "active") {
      const confirmed = window.confirm("با غیرفعال‌سازی سازمان والد، دسترسی عملیاتی آن متوقف می‌شود. ادامه می‌دهید؟");
      if (!confirmed) return;
    }
    setBusy(true); setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("sports_update_parent_organization", {
        p_tenant_id: tenantId,
        p_name: parentName.trim(),
        p_status: parentStatus,
      });
      if (error) throw new Error(error.message || "ذخیره مشخصات سازمان والد ناموفق بود.");
      const updated = Array.isArray(data) ? data[0] : data;
      if (!updated) throw new Error("پاسخ معتبر از پایگاه داده دریافت نشد.");
      setMemberships((rows) => rows.map((row) => row.tenant_id === tenantId && row.sports_tenants
        ? { ...row, sports_tenants: { ...row.sports_tenants, name: updated.name, status: updated.status } }
        : row));
      if (updated.status === "active") {
        await load(tenantId);
        setMessage("مشخصات سازمان والد ذخیره و سازمان فعال باقی ماند.");
      } else {
        setOrganizations([]);
        setMessage("سازمان والد غیرفعال شد. شناسه، اعضا، زیرسازمان‌ها و سوابق حفظ شدند.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ذخیره مشخصات سازمان والد ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ name: childName, slug, organization_type: type }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ایجاد واحد ناموفق بود.");
      setChildName(""); setSlug("");
      await load(tenantId);
      setMessage("واحد سازمانی ایجاد شد؛ عضویت مالک برای ایجادکننده مستقل ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ایجاد واحد ناموفق بود."); }
    finally { setBusy(false); }
  }

  const selected = memberships.find((row) => row.tenant_id === tenantId);
  const canManageChildren = (role === "owner" || role === "admin") && selected?.sports_tenants?.status === "active";
  const rootOwner = role === "owner" && selected?.sports_tenants?.parent_tenant_id === null;
  return <main className="content-area">
    <header className="section-heading">
      <div><span className="eyebrow">ORGANIZATION STRUCTURE</span><h1>مدیریت ساختار سازمانی</h1><p>سازمان والد را از عضویت‌های فعال خود انتخاب کنید.</p></div>
      <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
    </header>
    <section className="content-panel">
      <label className="field"><span>سازمان والد</span>
        <select value={tenantId} onChange={(event) => setTenantId(event.target.value)} disabled={loading || memberships.length === 0}>
          <option value="">انتخاب سازمان…</option>
          {memberships.map((row) => <option key={row.tenant_id} value={row.tenant_id}>{row.sports_tenants?.name ?? row.tenant_id} — {row.role}{row.sports_tenants?.status === "suspended" ? " — غیرفعال" : ""}</option>)}
        </select>
      </label>
      {selected && <p className="module-note">شناسه: {selected.sports_tenants?.slug} · نقش شما: {role} · وضعیت: {selected.sports_tenants?.status === "active" ? "فعال" : selected.sports_tenants?.status === "suspended" ? "غیرفعال" : selected.sports_tenants?.status}</p>}
    </section>
    {rootOwner && <section className="content-panel">
      <div className="section-heading"><h2>مدیریت سازمان والد</h2><span className="status-chip">فقط مالک اصلی</span></div>
      <form className="form-grid" onSubmit={updateParentOrganization}>
        <label className="field"><span>نام سازمان</span><input required minLength={2} maxLength={160} value={parentName} onChange={(event) => setParentName(event.target.value)} /></label>
        <label className="field"><span>شناسه ثابت سازمان</span><input value={selected?.sports_tenants?.slug ?? ""} readOnly dir="ltr" /></label>
        <label className="field"><span>وضعیت سازمان</span><select value={parentStatus} onChange={(event) => setParentStatus(event.target.value as "active" | "suspended")}><option value="active">فعال</option><option value="suspended">غیرفعال</option></select></label>
        <p className="module-note">شناسه و ارتباط زیرسازمان‌ها قابل تغییر نیست. غیرفعال‌سازی در صورت وجود زیرسازمان فعال، توسط پایگاه داده رد می‌شود.</p>
        <div className="form-actions"><button className="button button-primary" disabled={busy || selected?.sports_tenants?.status === "archived"}>{busy ? "در حال ثبت…" : "ذخیره تغییرات سازمان والد"}</button></div>
      </form>
    </section>}
    {canManageChildren && <section className="content-panel">
      <div className="section-heading"><h2>تعریف واحد زیرمجموعه</h2><span className="status-chip">دسترسی مدیریت</span></div>
      <form className="form-grid" onSubmit={createOrganization}>
        <label className="field"><span>نام واحد</span><input required minLength={2} maxLength={160} value={childName} onChange={(event) => setChildName(event.target.value)} /></label>
        <label className="field"><span>شناسه انگلیسی یکتا</span><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase())} placeholder="new-organization" /></label>
        <label className="field"><span>نوع واحد</span><select value={type} onChange={(event) => setType(event.target.value)}><option value="discipline_federation">هیئت رشته</option><option value="county">شهرستان</option><option value="club">باشگاه</option><option value="organization">واحد سازمانی</option></select></label>
        <div className="form-actions"><button className="button button-primary" disabled={busy || !tenantId}>{busy ? "در حال ثبت…" : "ایجاد واحد سازمانی"}</button></div>
      </form>
    </section>}
    {selected && !canManageChildren && !rootOwner && <section className="content-panel"><p className="module-note">برای ایجاد واحد، نقش مالک یا مدیر در یک سازمان فعال لازم است.</p></section>}
    <section className="content-panel">
      <div className="section-heading"><h2>واحدهای زیرمجموعه</h2><span className="status-chip">{organizations.length} واحد</span></div>
      <div className="table-wrap"><table><thead><tr><th>نام واحد</th><th>نوع</th><th>شناسه</th><th>وضعیت</th></tr></thead><tbody>
        {organizations.length ? organizations.map((item) => <tr key={item.id}><td>{item.name}</td><td>{typeLabels[item.organization_type] ?? item.organization_type}</td><td dir="ltr">{item.slug}</td><td>{item.status === "active" ? "فعال" : item.status}</td></tr>) : <tr><td colSpan={4} className="empty-cell">{tenantId ? "واحد زیرمجموعه‌ای ثبت نشده است یا سازمان غیرفعال است." : "ابتدا سازمان والد را انتخاب کنید."}</td></tr>}
      </tbody></table></div>
    </section>
    {message && <p className="notice" role="status">{message}</p>}
    <p className="module-note">عضویت والد به فرزند منتقل نمی‌شود؛ هر سازمان محدوده داده و مجوز مستقل دارد.</p>
  </main>;
}
