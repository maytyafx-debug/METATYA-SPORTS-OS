"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fromSportsDateTimeLocal, toSportsDateTimeLocal } from "@/lib/sports/date-time";

type TenantMembership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type Announcement = {
  id: string; title: string; summary: string; body: string; category: "news" | "notice" | "general";
  starts_at: string | null; expires_at: string | null; is_public: boolean; published_at: string | null; created_at: string;
};
const labels = { news: "خبر", notice: "اطلاعیه", general: "عمومی" };

export default function AnnouncementManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<Announcement["category"]>("notice");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/announcements", {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت اطلاعیه‌ها ناموفق بود.");
    setItems(payload.announcements ?? []);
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
        const rows = (data ?? []) as unknown as TenantMembership[];
        const managers = rows.filter((row) => (row.role === "owner" || row.role === "admin") && row.sports_tenants?.slug === "ilam-shooting");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("این حساب عضویت فعال با نقش مدیر یا مالک در هیئت تیراندازی استان ایلام ندارد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setItems([]);
    resetAnnouncementForm();
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void load(tenantId).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  function editAnnouncement(item: Announcement) { setEditingId(item.id); setTitle(item.title); setSummary(item.summary); setBody(item.body); setCategory(item.category); setStartsAt(item.starts_at ? toSportsDateTimeLocal(item.starts_at) : ""); setExpiresAt(item.expires_at ? toSportsDateTimeLocal(item.expires_at) : ""); }
  function resetAnnouncementForm() { setEditingId(null); setTitle(""); setSummary(""); setBody(""); setCategory("notice"); setStartsAt(""); setExpiresAt(""); }
  async function createAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true); setMessage("");
    try {
      const startsAtIso = startsAt ? fromSportsDateTimeLocal(startsAt) : null;
      const expiresAtIso = expiresAt ? fromSportsDateTimeLocal(expiresAt) : null;
      if ((startsAt && !startsAtIso) || (expiresAt && !expiresAtIso)) throw new Error("بازه زمانی اطلاعیه معتبر نیست.");
      const response = await fetch("/api/sports/announcements", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          ...(editingId ? { id: editingId, action: "update" } : {}), title, summary, body, category,
          starts_at: startsAtIso,
          expires_at: expiresAtIso,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت اطلاعیه انجام نشد.");
      resetAnnouncementForm(); await load(tenantId); setMessage(editingId ? "اصلاحات محتوا ذخیره شد." : "اطلاعیه ذخیره شد و تا زمان تأیید مدیر منتشر نخواهد شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت اطلاعیه ناموفق بود.");
    } finally { setSaving(false); }
  }


  async function removeDraft(item: Announcement) {
    if(item.is_public || !window.confirm("پیش‌نویس «"+item.title+"» حذف شود؟")) return;
    setBusy(item.id); setMessage("");
    try {
      const response=await fetch("/api/sports/announcements?id="+encodeURIComponent(item.id),{method:"DELETE",headers:{"x-tenant-id":tenantId}});
      const payload=await response.json(); if(!response.ok) throw new Error(payload.error || "حذف پیش‌نویس انجام نشد.");
      await load(tenantId); setMessage("پیش‌نویس حذف شد.");
    } catch(error) { setMessage(error instanceof Error?error.message:"حذف ناموفق بود."); }
    finally { setBusy(""); }
  }

  async function togglePublish(item: Announcement) {
    setBusy(item.id); setMessage("");
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: item.id, publish: !item.is_public }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار انجام نشد.");
      await load(tenantId);
      setMessage(item.is_public ? "انتشار اطلاعیه لغو شد." : "اطلاعیه در درگاه عمومی منتشر شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود.");
    } finally { setBusy(""); }
  }

  const manageable = memberships;
  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">OFFICIAL CONTENT DESK</span><h1>مدیریت اخبار و اطلاعیه‌ها</h1><p>ثبت، زمان‌بندی، انتشار و لغو انتشار محتوای رسمی سازمان.</p></div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      {manageable.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{manageable.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
      {tenantId && <form className="admin-inquiry-section announcement-editor" onSubmit={createAnnouncement}>
        <h2>{editingId ? "اصلاح محتوا" : "ثبت محتوای جدید"}</h2>
        <label>عنوان<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>خلاصه<input required minLength={3} maxLength={500} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
        <label>متن کامل<textarea required minLength={3} maxLength={12000} rows={6} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <label>دسته‌بندی<select value={category} onChange={(event) => setCategory(event.target.value as Announcement["category"])}><option value="notice">اطلاعیه</option><option value="news">خبر</option><option value="general">عمومی</option></select></label>
        <div className="announcement-dates"><label>شروع نمایش (اختیاری)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>پایان نمایش (اختیاری)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label></div>
        <button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ذخیره پیش‌نویس"}</button>{editingId && <button type="button" disabled={saving} onClick={resetAnnouncementForm}>انصراف</button>}
      </form>}
      <section className="admin-inquiry-section">
        <h2>محتوای ثبت‌شده</h2>
        {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>دسترسی مدیریتی فعال برای هیئت تیراندازی استان ایلام پیدا نشد.</p> : items.length === 0 ? <p>هنوز محتوایی ثبت نشده است.</p> : items.map((item) => (
          <article className="admin-inquiry-card" key={item.id}>
            <div><strong>{item.title}</strong><p>{labels[item.category]} · {item.summary}</p><small>{item.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}</small></div>
            <button type="button" onClick={() => editAnnouncement(item)}>ویرایش</button><button disabled={busy === item.id} onClick={() => void togglePublish(item)}>{busy === item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>{!item.is_public && <button type="button" disabled={busy===item.id} onClick={() => void removeDraft(item)}>حذف پیش‌نویس</button>}
          </article>
        ))}
      </section>
    </main>
  );
}
