"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type TenantMembership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Announcement = {
  id: string; title: string; summary: string; body: string; category: "news" | "notice" | "general";
  starts_at: string | null; expires_at: string | null; is_public: boolean; published_at: string | null;
  created_at: string; image_path?: string | null;
};
const labels = { news: "خبر", notice: "اطلاعیه", general: "عمومی" };
const bucket = "sports-announcement-images";

export default function AnnouncementManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<Announcement["category"]>("notice");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [currentImage, setCurrentImage] = useState("");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/announcements", { headers: { "x-tenant-id": id }, cache: "no-store" });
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
          .select("tenant_id,role,sports_tenants!inner(name)")
          .eq("user_id", user.id).eq("status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as TenantMembership[])
          .filter((row) => row.role === "owner" || row.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("برای مدیریت اطلاعیه‌ها به نقش مدیر یا مالک سازمان نیاز دارید.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void load(tenantId).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  function resetEditor() {
    setEditingId(""); setTitle(""); setSummary(""); setBody(""); setCategory("notice");
    setStartsAt(""); setExpiresAt(""); setImageFile(null); setCurrentImage("");
  }

  function edit(item: Announcement) {
    setEditingId(item.id); setTitle(item.title); setSummary(item.summary); setBody(item.body);
    setCategory(item.category);
    setStartsAt(item.starts_at ? new Date(item.starts_at).toISOString().slice(0, 16) : "");
    setExpiresAt(item.expires_at ? new Date(item.expires_at).toISOString().slice(0, 16) : "");
    setCurrentImage(item.image_path ?? ""); setImageFile(null);
    setMessage("محتوا برای ویرایش بارگذاری شد.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    if (imageFile && (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(imageFile.type) || imageFile.size > 5 * 1024 * 1024)) {
      setMessage("فرمت تصویر معتبر نیست یا حجم آن بیش از ۵ مگابایت است."); return;
    }
    setSaving(true); setMessage("");
    const wasEditing = Boolean(editingId);
    let savedId = editingId;
    try {
      const supabase = createSupabaseBrowserClient();
      const dateFields = {
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      const fields = { title, summary, body, category, ...dateFields };
      let id = editingId;
      const hasNewImage = Boolean(imageFile);
      if (!id) {
        const response = await fetch("/api/sports/announcements", {
          method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify(fields),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "ثبت پیش‌نویس انجام نشد.");
        id = payload.announcement.id;
        savedId = id;
        setEditingId(id);
        setItems((current) => [payload.announcement as Announcement, ...current.filter((item) => item.id !== id)]);
      }
      let imagePath = currentImage || null;
      if (imageFile) {
        const extension = imageFile.type === "image/png" ? "png" : imageFile.type === "image/webp" ? "webp" : imageFile.type === "image/avif" ? "avif" : "jpg";
        const path = `${tenantId}/${id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from(bucket).upload(path, imageFile, { contentType: imageFile.type, upsert: false });
        if (uploadError) throw new Error("پیش‌نویس ذخیره شد، اما بارگذاری تصویر انجام نشد: " + uploadError.message);
        imagePath = path;
        setCurrentImage(path);
        setImageFile(null);
      }
      if (wasEditing || hasNewImage) {
        const response = await fetch("/api/sports/announcements", {
          method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify({ id, ...fields, image_path: imagePath }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error("پیش‌نویس ذخیره شد، اما اتصال تغییرات/تصویر انجام نشد: " + (payload.error || "خطای نامشخص"));
      }
      await load(tenantId);
      resetEditor();
      setMessage(wasEditing ? "اصلاحات محتوا ذخیره شد." : "پیش‌نویس ذخیره شد.");
    } catch (error) {
      if (savedId) {
        setEditingId(savedId);
        try { await load(tenantId); } catch { /* Keep the locally confirmed draft visible. */ }
      }
      setMessage(error instanceof Error ? error.message : "ذخیره محتوا ناموفق بود.");
    } finally { setSaving(false); }
  }

  async function togglePublish(item: Announcement) {
    setBusy(item.id); setMessage("");
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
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

  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">OFFICIAL CONTENT DESK</span><h1>مدیریت اخبار و اطلاعیه‌ها</h1><p>ثبت، زمان‌بندی، ویرایش، تصویر و انتشار محتوای رسمی سازمان.</p></div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
      {tenantId && <form className="admin-inquiry-section announcement-editor" onSubmit={saveAnnouncement}>
        <h2>{editingId ? "ویرایش محتوا" : "ثبت محتوای جدید"}</h2>
        <label>عنوان<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>خلاصه<input required minLength={3} maxLength={500} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
        <label>متن کامل<textarea required minLength={3} maxLength={12000} rows={9} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <label>دسته‌بندی<select value={category} onChange={(event) => setCategory(event.target.value as Announcement["category"])}><option value="notice">اطلاعیه</option><option value="news">خبر</option><option value="general">عمومی</option></select></label>
        <div className="announcement-dates"><label>شروع نمایش (اختیاری)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>پایان نمایش (اختیاری)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label></div>
        <label>تصویر خبر (JPG، PNG، WebP یا AVIF؛ حداکثر ۵ مگابایت)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></label>
        {currentImage && !imageFile && <small>برای این محتوا تصویر ثبت شده است؛ انتخاب تصویر جدید آن را جایگزین می‌کند.</small>}
        {imageFile && <small>تصویر انتخاب‌شده: {imageFile.name}</small>}
        <div className="announcement-editor-actions"><button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ذخیره پیش‌نویس"}</button>{editingId && <button type="button" className="button button-quiet" onClick={resetEditor}>انصراف از ویرایش</button>}</div>
      </form>}
      <section className="admin-inquiry-section">
        <h2>محتوای ثبت‌شده</h2>
        {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : items.length === 0 ? <p>هنوز محتوایی ثبت نشده است.</p> : items.map((item) => (
          <article className="admin-inquiry-card announcement-list-card" key={item.id}>
            <div><strong>{item.title}</strong><p>{labels[item.category]} · {item.summary}</p>
              <details className="announcement-full-text"><summary>مشاهده متن کامل</summary><p>{item.body}</p></details>
              <small>{item.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}</small></div>
            <div className="announcement-card-actions"><button type="button" className="button button-quiet" onClick={() => edit(item)}>ویرایش</button><button type="button" disabled={busy === item.id} onClick={() => void togglePublish(item)}>{busy === item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button></div>
          </article>
        ))}
      </section>
    </main>
  );
}
