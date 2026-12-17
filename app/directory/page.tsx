"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type Entry = { id: string; sport_catalogue_id: string | null; entry_type: "club" | "facility"; name: string; sport_type: string | null; city: string; public_address: string | null; public_phone: string | null; website_url: string | null; description: string | null; is_public: boolean };
export default function SportsDirectoryManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [entryType, setEntryType] = useState<"club" | "facility">("club");
  const [name, setName] = useState("");
  const [sportType, setSportType] = useState("");
  const [sportCatalogueId, setSportCatalogueId] = useState("");
  const [city, setCity] = useState("ایلام");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/directory", { headers: { "x-tenant-id": id }, cache: "no-store" });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت فهرست ناموفق بود.");
    setEntries(payload.entries ?? []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active").eq("sports_tenants.slug", "ilam-shooting");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((row) => (row.role === "owner" || row.role === "admin") && row.sports_tenants?.slug === "ilam-shooting");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("این حساب عضویت فعال مدیریتی در هیئت تیراندازی استان ایلام ندارد.");
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود."); }
      finally { if (active) setLoading(false); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setEntries([]);
    resetEntryForm();
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void load(tenantId).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت فهرست ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  function editEntry(item: Entry) { setEditingId(item.id); setEntryType(item.entry_type); setName(item.name); setSportType(item.sport_type ?? ""); setSportCatalogueId(item.sport_catalogue_id ?? ""); setCity(item.city); setAddress(item.public_address ?? ""); setPhone(item.public_phone ?? ""); setWebsite(item.website_url ?? ""); setDescription(item.description ?? ""); }
  function resetEntryForm() { setEditingId(null); setName(""); setSportType(""); setSportCatalogueId(""); setAddress(""); setPhone(""); setWebsite(""); setDescription(""); }
  async function createEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/sports/directory", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ ...(editingId ? { id: editingId, action: "update" } : {}), entry_type: entryType, name, sport_type: sportType || null, sport_catalogue_id: sportCatalogueId || null, city, public_address: address || null, public_phone: phone || null, website_url: website || null, description: description || null }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت مورد انجام نشد.");
      resetEntryForm(); await load(tenantId); setMessage(editingId ? "اصلاحات مورد ذخیره شد." : "مورد ذخیره شد و تا زمان تأیید مدیر در درگاه عمومی نمایش داده نمی‌شود.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت مورد ناموفق بود."); }
    finally { setSaving(false); }
  }


  async function removeDraft(entry: Entry) {
    if(entry.is_public || !window.confirm("پیش‌نویس «"+entry.name+"» حذف شود؟")) return;
    setBusy(entry.id); setMessage("");
    try {
      const response=await fetch("/api/sports/directory?id="+encodeURIComponent(entry.id),{method:"DELETE",headers:{"x-tenant-id":tenantId}});
      const payload=await response.json(); if(!response.ok) throw new Error(payload.error || "حذف پیش‌نویس انجام نشد.");
      await load(tenantId); setMessage("پیش‌نویس از فهرست حذف شد.");
    } catch(error) { setMessage(error instanceof Error?error.message:"حذف ناموفق بود."); }
    finally { setBusy(""); }
  }

  async function toggle(entry: Entry) {
    setBusy(entry.id); setMessage("");
    try {
      const response = await fetch("/api/sports/directory", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: entry.id, publish: !entry.is_public }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار ناموفق بود.");
      await load(tenantId); setMessage(entry.is_public ? "نمایش عمومی لغو شد." : "مورد در فهرست عمومی منتشر شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود."); }
    finally { setBusy(""); }
  }

  return <main className="admin-inquiries" dir="rtl">
    <header className="admin-inquiries-header"><div><span className="public-eyebrow">SPORTS DIRECTORY</span><h1>مدیریت باشگاه‌ها و مراکز ورزشی</h1><p>فهرست عمومی فقط شامل اطلاعاتی است که سازمان برای انتشار آن‌ها تأیید داده است.</p></div><Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link></header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(e) => setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((m) => <option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name ?? m.tenant_id}</option>)}</select></label>}
    {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
    {tenantId && <form className="admin-inquiry-section announcement-editor" onSubmit={createEntry}>
      <h2>{editingId ? "اصلاح اطلاعات باشگاه یا مرکز" : "ثبت باشگاه یا مرکز جدید"}</h2>
      <label>نوع مورد<select value={entryType} onChange={(e) => setEntryType(e.target.value as "club" | "facility")}><option value="club">باشگاه ورزشی</option><option value="facility">مرکز / مجموعه ورزشی</option></select></label>
      <label>نام<input required minLength={2} maxLength={180} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <SportCatalogueField tenantId={tenantId} value={sportCatalogueId} onChange={(id, name) => { setSportCatalogueId(id); setSportType(name); }} />
      {!sportCatalogueId && <label>رشته ورزشی (متن آزاد)<input maxLength={100} value={sportType} onChange={(e) => setSportType(e.target.value)} /></label>}
      <label>شهر<input required minLength={2} maxLength={100} value={city} onChange={(e) => setCity(e.target.value)} /></label>
      <label>نشانی عمومی (اختیاری)<input maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <label>تلفن عمومی (اختیاری)<input maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label>وب‌سایت (اختیاری)<input type="url" placeholder="https://" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      <label>توضیحات (اختیاری)<textarea rows={4} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ذخیره پیش‌نویس"}</button>{editingId && <button type="button" disabled={saving} onClick={resetEntryForm}>انصراف</button>}
    </form>}
    <section className="admin-inquiry-section"><h2>فهرست ثبت‌شده</h2>
      {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>دسترسی مدیریتی فعال برای هیئت تیراندازی استان ایلام پیدا نشد.</p> : entries.length === 0 ? <p>موردی ثبت نشده است.</p> : entries.map((entry) => <article className="admin-inquiry-card" key={entry.id}>
        <div><strong>{entry.name}</strong><p>{entry.entry_type === "club" ? "باشگاه" : "مرکز ورزشی"} · {entry.city} · {entry.sport_type || "رشته نامشخص"}</p><small>{entry.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}</small></div>
        <button type="button" onClick={() => editEntry(entry)}>ویرایش</button><button disabled={busy === entry.id} onClick={() => void toggle(entry)}>{busy === entry.id ? "در حال ثبت…" : entry.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>{!entry.is_public && <button type="button" disabled={busy===entry.id} onClick={() => void removeDraft(entry)}>حذف پیش‌نویس</button>}
      </article>)}
    </section>
  </main>;
}
