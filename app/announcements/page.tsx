"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function toDateTimeLocal(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

type TenantMembership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Announcement = {
id: string; title: string; summary: string; body: string; category: "news" | "notice" | "general";
  starts_at: string | null; expires_at: string | null; is_public: boolean; published_at: string | null; created_at: string; has_image?: boolean;
};
const labels = { news: "خبر", notice: "اطلاعیه", general: "عمومی" };

export default function AnnouncementManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [items, setItems] = useState<Announcement[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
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
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const load = useCallback(async (id: string, offset = 0, append = false): Promise<Announcement[]> => {
    if (!id) return [];
    const response = await fetch("/api/sports/announcements?offset=" + offset, {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); throw new Error("نشست شما منقضی شده است؛ دوباره وارد شوید."); }
    if (!response.ok) throw new Error(payload.error || "دریافت اطلاعیه‌ها ناموفق بود.");
    const announcements = (payload.announcements ?? []) as Announcement[];
    setItems((current) => append ? [...current, ...announcements] : announcements);
    setHasMore(Boolean(payload.has_more));
    return announcements;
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
        const rows = (data ?? []) as unknown as TenantMembership[];
        const managers = rows.filter((row) => row.role === "owner" || row.role === "admin");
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
    setEditingId(null); setTitle(""); setSummary(""); setBody(""); setCategory("notice");
    setStartsAt(""); setExpiresAt(""); setImageFile(null); setCurrentImageUrl(null); setRemoveImage(false);
    const picker = document.getElementById("announcement-image") as HTMLInputElement | null;
    if (picker) picker.value = "";
  }

  function startEdit(item: Announcement) {
    setEditingId(item.id); setTitle(item.title); setSummary(item.summary); setBody(item.body);
    setCategory(item.category); setStartsAt(toDateTimeLocal(item.starts_at)); setExpiresAt(toDateTimeLocal(item.expires_at));
    setCurrentImageUrl(item.image_url ?? null); setImageFile(null); setRemoveImage(false);
    const picker = document.getElementById("announcement-image") as HTMLInputElement | null;
    if (picker) picker.value = "";
    document.querySelector(".announcement-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function saveAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true); setMessage("");
    let savedId = editingId;
    try {
      const response = await fetch("/api/sports/announcements", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          title, summary, body, category,
          starts_at: startsAt ? new Date(startsAt).toISOString() : null,
          expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "ذخیره محتوای خبر انجام نشد.");
      savedId = payload.announcement?.id ?? editingId;
      if (!savedId) throw new Error("شناسه خبر ذخیره‌شده از سرور دریافت نشد.");

      if (imageFile) {
        const prepareResponse = await fetch("/api/sports/announcements/image", {
          method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify({ action: "prepare", announcement_id: savedId, content_type: imageFile.type, file_size: imageFile.size }),
        });
        const prepared = await prepareResponse.json().catch(() => ({}));
        if (!prepareResponse.ok) throw new Error(prepared.error || "آماده‌سازی بارگذاری تصویر ناموفق بود.");
        const supabase = createSupabaseBrowserClient();
        const { error: uploadError } = await supabase.storage.from("sports-announcement-images")
          .uploadToSignedUrl(prepared.path, prepared.token, imageFile, { contentType: imageFile.type, upsert: false });
        if (uploadError) throw new Error("بارگذاری مستقیم تصویر ناموفق بود: " + uploadError.message);
        const completeResponse = await fetch("/api/sports/announcements/image", {
          method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify({ action: "complete", announcement_id: savedId, path: prepared.path }),
        });
        const completed = await completeResponse.json().catch(() => ({}));
        if (!completeResponse.ok) throw new Error(completed.error || "اتصال تصویر بارگذاری‌شده به خبر ناموفق بود.");
      } else if (removeImage && editingId) {
        const removeResponse = await fetch("/api/sports/announcements/image", {
          method: "DELETE", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify({ announcement_id: editingId }),
        });
        const removed = await removeResponse.json().catch(() => ({}));
        if (!removeResponse.ok) throw new Error(removed.error || "حذف تصویر خبر ناموفق بود.");
      }

      // Read the record back from the API after the write. A successful PATCH response
      // alone is not enough: keep the editor open unless the persisted values are visible.
      const persistedItems = await load(tenantId);
      const persisted = persistedItems.find((item) => item.id === savedId);
      const expectedStartsAt = startsAt ? new Date(startsAt).getTime() : null;
      const expectedExpiresAt = expiresAt ? new Date(expiresAt).getTime() : null;
      const persistedStartsAt = persisted?.starts_at ? new Date(persisted.starts_at).getTime() : null;
      const persistedExpiresAt = persisted?.expires_at ? new Date(persisted.expires_at).getTime() : null;
      if (!persisted || persisted.title !== title.trim() || persisted.summary !== summary.trim() ||
          persisted.body !== body.trim() || persisted.category !== category ||
          persistedStartsAt !== expectedStartsAt || persistedExpiresAt !== expectedExpiresAt) {
        throw new Error("پاسخ ذخیره دریافت شد، اما بازخوانی پایگاه داده با متن و زمان‌بندی جدید مطابقت ندارد؛ فرم باز نگه داشته شد تا اصلاحات از دست نرود.");
      }
      resetEditor();
      setMessage(editingId ? "ویرایش از پایگاه داده دوباره خوانده و تأیید شد؛ متن و زمان‌بندی ذخیره شده‌اند." : "خبر/اطلاعیه ذخیره و از پایگاه داده دوباره خوانده شد؛ محتوا تا زمان انتشار مدیر خصوصی می‌ماند.");
    } catch (error) {
      if (savedId && !editingId) setEditingId(savedId);
      await load(tenantId).catch(() => undefined);
      setMessage(error instanceof Error ? error.message : "ذخیره خبر یا تصویر ناموفق بود. اطلاعات متن حفظ شده است؛ امکان تلاش مجدد وجود دارد.");
    } finally { setSaving(false); }
  }

  async function togglePublish(item: Announcement) {
    setBusy(item.id); setMessage("");
    let databaseWriteSucceeded = false;
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: item.id, publish: !item.is_public }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار انجام نشد.");
      databaseWriteSucceeded = true;
      setItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, is_public: !item.is_public, published_at: !item.is_public ? (payload.publication?.published_at ?? new Date().toISOString()) : null }
        : entry));
      try {
        await load(tenantId);
        setMessage(item.is_public ? "لغو انتشار در پایگاه داده ثبت و وضعیت دوباره خوانده شد." : "انتشار در پایگاه داده ثبت و وضعیت دوباره خوانده شد.");
      } catch {
        setMessage(item.is_public
          ? "لغو انتشار در پایگاه داده ثبت شد؛ اما تازه‌سازی فهرست با مشکل روبه‌رو شد. صفحه را دوباره بارگذاری کنید."
          : "انتشار در پایگاه داده ثبت شد؛ اما تازه‌سازی فهرست با مشکل روبه‌رو شد. انتشار ناموفق نیست.");
      }
    } catch (error) {
      setMessage(databaseWriteSucceeded
        ? "تغییر در پایگاه داده ثبت شد، اما نمایش وضعیت نیازمند تازه‌سازی است."
        : error instanceof Error ? error.message : "تغییر وضعیت انتشار انجام نشد.");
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
      {tenantId && <form className="admin-inquiry-section announcement-editor" onSubmit={saveAnnouncement}>
        <h2>{editingId ? "ویرایش خبر و اطلاعیه" : "ثبت محتوای جدید"}</h2>
        <label>عنوان<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>خلاصه<input required minLength={3} maxLength={500} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
        <label>متن کامل<textarea required minLength={3} maxLength={12000} rows={6} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <label>تصویر خبر یا اطلاعیه (اختیاری، JPG/PNG/WebP/AVIF تا ۸ مگابایت؛ بارگذاری مستقیم و امن)<input id="announcement-image" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { setImageFile(event.target.files?.[0] ?? null); setRemoveImage(false); }} />{currentImageUrl && !removeImage && <span className="announcement-image-preview"><img src={currentImageUrl} alt="تصویر فعلی خبر" /><button type="button" className="button button-quiet" onClick={() => { setRemoveImage(true); setImageFile(null); }}>حذف تصویر فعلی</button></span>}{removeImage && <small>تصویر فعلی پس از ذخیره اصلاحات حذف می‌شود.</small>}</label>
        <label>دسته‌بندی<select value={category} onChange={(event) => setCategory(event.target.value as Announcement["category"])}><option value="notice">اطلاعیه</option><option value="news">خبر</option><option value="general">عمومی</option></select></label>
        <div className="announcement-dates"><label>شروع نمایش (اختیاری)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>پایان نمایش (اختیاری)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label></div>
        <div className="announcement-editor-actions"><button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ذخیره پیش‌نویس"}</button>{editingId && <button type="button" className="button button-quiet" disabled={saving} onClick={resetEditor}>انصراف از ویرایش</button>}</div>
      </form>}
      <section className="admin-inquiry-section">
        <h2>محتوای ثبت‌شده</h2>
        {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : items.length === 0 ? <p>هنوز محتوایی ثبت نشده است.</p> : items.map((item) => (
          <article className="admin-inquiry-card announcement-admin-card" key={item.id}>
            <div className="announcement-admin-content">
              {item.has_image && <small>تصویر پیوست دارد · برای کاهش زمان بارگذاری، تصویر در فهرست دانلود نمی‌شود.</small>}
              <strong>{item.title}</strong><p>{labels[item.category]} · {item.summary}</p>
              <details className="announcement-admin-full-details">
                <summary>نمایش متن کامل و جزئیات انتشار</summary>
                <div>{item.body}</div>
                <small>ایجاد: {new Date(item.created_at).toLocaleString("fa-IR")}</small>
                {item.published_at && <small>تاریخ انتشار: {new Date(item.published_at).toLocaleString("fa-IR")}</small>}
                {item.starts_at && <small>شروع نمایش: {new Date(item.starts_at).toLocaleString("fa-IR")}</small>}
                {item.expires_at && <small>پایان نمایش: {new Date(item.expires_at).toLocaleString("fa-IR")}</small>}
              </details>
              <small>{item.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}</small>
            </div>
            <div className="announcement-admin-actions">
              <button type="button" className="button button-quiet" disabled={saving || busy === item.id} onClick={() => startEdit(item)}>ویرایش محتوا و تصویر</button>
              <button type="button" className="button button-quiet" disabled={busy === item.id} onClick={() => void togglePublish(item)}>{busy === item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>
            </div>
          </article>
        ))}
        {!loading && hasMore && <button type="button" className="button button-quiet" disabled={loadingMore} onClick={async () => {
          setLoadingMore(true);
          try { await load(tenantId, items.length, true); }
          catch (error) { setMessage(error instanceof Error ? error.message : "دریافت ادامه فهرست ناموفق بود."); }
          finally { setLoadingMore(false); }
        }}>{loadingMore ? "در حال دریافت…" : "نمایش ۲۰ محتوای قدیمی‌تر"}</button>}
      </section>
    </main>
  );
}
