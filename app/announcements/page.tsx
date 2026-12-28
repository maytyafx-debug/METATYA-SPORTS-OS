"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatSportsDateTime, fromSportsDateTimeLocal, toSportsDateTimeLocal } from "@/lib/sports/date-time";

type TenantMembership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Announcement = {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: "news" | "notice" | "general";
  starts_at: string | null;
  expires_at: string | null;
  is_public: boolean;
  published_at: string | null;
  created_at: string;
  image_path?: string | null;
};
type StatusFilter = "all" | "draft" | "published" | "scheduled" | "expired";


const tenantUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const labels: Record<Announcement["category"], string> = {
  news: "خبر",
  notice: "اطلاعیه",
  general: "عمومی",
};

function statusOf(item: Announcement): { label: string; tone: string } {
  if (!item.is_public) return { label: "پیش‌نویس خصوصی", tone: "draft" };
  const now = Date.now();
  if (item.expires_at && Date.parse(item.expires_at) <= now) return { label: "منقضی‌شده", tone: "expired" };
  if (item.starts_at && Date.parse(item.starts_at) > now) return { label: "زمان‌بندی‌شده", tone: "scheduled" };
  return { label: "منتشرشده", tone: "published" };
}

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
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [currentImage, setCurrentImage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | Announcement["category"]>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const load = useCallback(async (id: string, signal?: AbortSignal) => {
    if (!id) return;
    const response = await fetch("/api/sports/announcements", {
      headers: { "x-tenant-id": id },
      cache: "no-store",
      signal,
    });
    const payload = await response.json();
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error(payload.error || "دریافت اخبار و اطلاعیه‌ها ناموفق بود.");
    setItems(Array.isArray(payload.announcements) ? payload.announcements : []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as TenantMembership[];
        const managers = rows.filter((row) => row.role === "owner" || row.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("برای مدیریت اخبار و اطلاعیه‌ها به نقش مدیر یا مالک سازمان نیاز دارید.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setItems([]);
    resetForm();
    if (!tenantId) {
      setLoading(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    void load(tenantId, controller.signal)
      .catch((error) => {
        if (active && !controller.signal.aborted) {
          setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, load]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setSummary("");
    setBody("");
    setCategory("notice");
    setStartsAt("");
    setExpiresAt("");
    setImageFile(null);
    setCurrentImage("");
  }

  function editAnnouncement(item: Announcement) {
    setEditingId(item.id);
    setTitle(item.title);
    setSummary(item.summary);
    setBody(item.body);
    setCategory(item.category);
    setStartsAt(item.starts_at ? toSportsDateTimeLocal(item.starts_at) : "");
    setExpiresAt(item.expires_at ? toSportsDateTimeLocal(item.expires_at) : "");
    setCurrentImage(item.image_path ?? "");
    setImageFile(null);
    setMessage("محتوای انتخاب‌شده برای ویرایش بارگذاری شد.");
    document.getElementById("announcement-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function saveAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    if (!tenantUuid.test(tenantId)) {
      setMessage("شناسه داخلی سازمان معتبر نیست؛ نام سازمان نباید به‌جای شناسه UUID ارسال شود. سازمان را دوباره از فهرست عضویت‌های مجاز انتخاب کنید.");
      return;
    }
    if (imageFile && (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(imageFile.type) || imageFile.size > 5 * 1024 * 1024)) {
      setMessage("فرمت تصویر معتبر نیست یا حجم آن بیش از ۵ مگابایت است."); return;
    }
    setSaving(true); setMessage("");
    const wasEditing = Boolean(editingId);
    let savedId = editingId;
    try {
      const startsAtIso = startsAt ? fromSportsDateTimeLocal(startsAt) : null;
      const expiresAtIso = expiresAt ? fromSportsDateTimeLocal(expiresAt) : null;
      if ((startsAt && !startsAtIso) || (expiresAt && !expiresAtIso)) throw new Error("تاریخ شروع یا پایان معتبر نیست.");
      if (startsAtIso && expiresAtIso && Date.parse(expiresAtIso) <= Date.parse(startsAtIso)) throw new Error("زمان پایان باید بعد از زمان شروع باشد.");
      const fields = { title, summary, body, category, starts_at: startsAtIso, expires_at: expiresAtIso };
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
        const uploadForm = new FormData();
        uploadForm.set("announcement_id", String(id));
        uploadForm.set("file", imageFile);
        const uploadResponse = await fetch("/api/sports/announcements/image", {
          method: "POST",
          headers: { "x-tenant-id": tenantId },
          body: uploadForm,
        });
        const uploadPayload = await uploadResponse.json().catch(() => ({}));
        if (!uploadResponse.ok) {
          const prefix = wasEditing ? "ویرایش متن ذخیره نشد؛ " : "پیش‌نویس متن ذخیره شد؛ ";
          throw new Error(prefix + (uploadPayload.error || "بارگذاری تصویر انجام نشد."));
        }
        if (typeof uploadPayload.image_path !== "string") {
          throw new Error("تصویر بارگذاری شد، اما مسیر ذخیره آن تأیید نشد.");
        }
        const uploadedPath: string = uploadPayload.image_path;
        imagePath = uploadedPath;
        setCurrentImage(uploadedPath);
        setImageFile(null);
      }
      if (wasEditing || hasNewImage) {
        const response = await fetch("/api/sports/announcements", {
          method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
          body: JSON.stringify({ id, ...fields, image_path: imagePath }),
        });
        const payload = await response.json();
        if (!response.ok) {
          const prefix = wasEditing ? "ذخیره اصلاحات محتوا کامل نشد: " : "پیش‌نویس ذخیره شد، اما تکمیل ثبت محتوا انجام نشد: ";
          throw new Error(prefix + (payload.error || "خطای نامشخص"));
        }
      }
      await load(tenantId);
      resetForm();
      setMessage(wasEditing ? "ویرایش محتوا ذخیره شد." : "پیش‌نویس ذخیره شد.");
    } catch (error) {
      if (savedId) {
        setEditingId(savedId);
        try { await load(tenantId); } catch { /* Keep locally confirmed draft visible. */ }
      }
      setMessage(error instanceof Error ? error.message : "ذخیره محتوا ناموفق بود.");
    } finally { setSaving(false); }
  }

  async function togglePublish(item: Announcement) {
    const nextState = !item.is_public;
    const prompt = nextState
      ? "این محتوا پس از تأیید در درگاه عمومی نمایش داده می‌شود. انتشار انجام شود؟"
      : "انتشار این محتوا لغو شود؟";
    if (!window.confirm(prompt)) return;
    setBusy(item.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: item.id, publish: nextState }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار انجام نشد.");
      await load(tenantId);
      setMessage(nextState ? "محتوا در درگاه عمومی منتشر شد یا برای زمان شروع تنظیم شد." : "انتشار محتوا لغو شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود.");
    } finally {
      setBusy("");
    }
  }

  async function removeDraft(item: Announcement) {
    if (item.is_public || !window.confirm("پیش‌نویس «" + item.title + "» حذف شود؟")) return;
    setBusy(item.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/announcements?id=" + encodeURIComponent(item.id), {
        method: "DELETE",
        headers: { "x-tenant-id": tenantId },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "حذف پیش‌نویس انجام نشد.");
      if (editingId === item.id) resetForm();
      await load(tenantId);
      setMessage("پیش‌نویس حذف شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "حذف پیش‌نویس ناموفق بود.");
    } finally {
      setBusy("");
    }
  }

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("fa");
    return items.filter((item) => {
      const matchesQuery = !normalized || [item.title, item.summary, item.body]
        .some((value) => value.toLocaleLowerCase("fa").includes(normalized));
      const matchesCategory = categoryFilter === "all" || item.category === categoryFilter;
      const state = statusOf(item);
      const matchesStatus = statusFilter === "all" ||
        (statusFilter === "draft" && !item.is_public) ||
        (statusFilter === "published" && state.tone === "published") ||
        (statusFilter === "scheduled" && state.tone === "scheduled") ||
        (statusFilter === "expired" && state.tone === "expired");
      return matchesQuery && matchesCategory && matchesStatus;
    });
  }, [items, query, categoryFilter, statusFilter]);

  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div>
          <span className="public-eyebrow">LATEST NEWS · OFFICIAL CONTENT DESK</span>
          <h1>مرکز اخبار و اطلاع‌رسانی</h1>
          <p>مدیریت یکپارچه خبرها، اطلاعیه‌های رسمی، پیش‌نویس‌ها و انتشار زمان‌بندی‌شده.</p>
        </div>
        <div className="form-actions">
          <Link href="/portal#news" className="button button-quiet">مشاهده اخبار عمومی</Link>
          <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
        </div>
      </header>

      {memberships.length > 1 && (
        <label className="field inquiry-tenant">
          <span>سازمان فعال</span>
          <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
            <option value="">انتخاب سازمان</option>
            {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
          </select>
        </label>
      )}

      {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}

      {tenantId && (
        <form id="announcement-editor" className="admin-inquiry-section announcement-editor" onSubmit={saveAnnouncement}>
          <div className="section-heading">
            <div>
              <span className="public-eyebrow">CONTENT EDITOR</span>
              <h2>{editingId ? "ویرایش محتوا" : "ثبت خبر یا اطلاعیه جدید"}</h2>
            </div>
            <span className="status-chip">{editingId ? "در حال ویرایش" : "پیش‌نویس تا زمان انتشار"}</span>
          </div>
          <label>عنوان محتوا<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label>خلاصه خبر<input required minLength={3} maxLength={500} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
          <label>متن کامل<textarea required minLength={3} maxLength={12000} rows={8} value={body} onChange={(event) => setBody(event.target.value)} /></label>
          <label>نوع محتوا
            <select value={category} onChange={(event) => setCategory(event.target.value as Announcement["category"])}>
              <option value="news">خبر</option>
              <option value="notice">اطلاعیه</option>
              <option value="general">اطلاع‌رسانی عمومی</option>
            </select>
          </label>
          <div className="announcement-dates">
            <label>شروع نمایش (اختیاری)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
            <label>پایان نمایش (اختیاری)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>
          </div>
          <label>تصویر خبر (JPG، PNG، WebP یا AVIF؛ حداکثر ۵ مگابایت)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></label>
          {currentImage && !imageFile && <small>برای این محتوا تصویر ثبت شده است؛ انتخاب تصویر جدید آن را جایگزین می‌کند.</small>}
          {imageFile && <small>تصویر انتخاب‌شده: {imageFile.name}</small>}
          <div className="form-actions">
            <button type="submit" disabled={saving || !tenantId}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ذخیره پیش‌نویس"}</button>
            {editingId && <button type="button" className="button button-quiet" disabled={saving} onClick={resetForm}>انصراف از ویرایش</button>}
          </div>
        </form>
      )}

      <section className="admin-inquiry-section">
        <div className="section-heading">
          <div><span className="public-eyebrow">CONTENT LIBRARY</span><h2>فهرست محتوا</h2></div>
          <span className="status-chip">{filteredItems.length.toLocaleString("fa-IR")} مورد</span>
        </div>
        <div className="announcement-filters">
          <label className="field"><span>جست‌وجو</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="عنوان، خلاصه یا متن خبر…" /></label>
          <label className="field"><span>دسته‌بندی</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as typeof categoryFilter)}>
              <option value="all">همه دسته‌ها</option><option value="news">خبر</option><option value="notice">اطلاعیه</option><option value="general">عمومی</option>
            </select>
          </label>
          <label className="field"><span>وضعیت</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
              <option value="all">همه وضعیت‌ها</option><option value="draft">پیش‌نویس</option><option value="published">منتشرشده</option><option value="scheduled">زمان‌بندی‌شده</option><option value="expired">منقضی‌شده</option>
            </select>
          </label>
        </div>
        {loading ? <p>در حال دریافت محتوا…</p> : !tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : filteredItems.length === 0 ? <p className="empty-cell">محتوایی با این فیلترها پیدا نشد.</p> : (
          <div className="announcement-list">
            {filteredItems.map((item) => {
              const state = statusOf(item);
              return (
                <article className="admin-inquiry-card announcement-card" key={item.id}>
                  <div className="announcement-card-main">
                    <div className="announcement-card-meta">
                      <span className="status-chip">{labels[item.category]}</span>
                      <span className={"status-chip announcement-status-" + state.tone}>{state.label}</span>
                    </div>
                    <strong>{item.title}</strong>
                    <p>{item.summary}</p>
                    <small>ایجاد: {formatSportsDateTime(item.created_at)}{item.published_at ? " · انتشار: " + formatSportsDateTime(item.published_at) : ""}</small>
                    {item.starts_at && <small>شروع نمایش: {formatSportsDateTime(item.starts_at)}</small>}
                    {item.expires_at && <small>پایان نمایش: {formatSportsDateTime(item.expires_at)}</small>}
                    <details className="announcement-preview"><summary>پیش‌نمایش متن کامل</summary><p>{item.body}</p></details>
                  </div>
                  <div className="announcement-card-actions">
                    <button type="button" className="button button-quiet" disabled={busy === item.id || saving} onClick={() => editAnnouncement(item)}>ویرایش</button>
                    <button type="button" className="button button-primary" disabled={busy === item.id || saving} onClick={() => void togglePublish(item)}>
                      {busy === item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}
                    </button>
                    {!item.is_public && <button type="button" className="button button-quiet" disabled={busy === item.id || saving} onClick={() => void removeDraft(item)}>حذف پیش‌نویس</button>}
                    {item.is_public && <Link className="button button-quiet" href={"/news/" + item.id} target="_blank">مشاهده خبر عمومی</Link>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <p className="module-note">انتشار عمومی فقط از مسیر مجاز مدیر/مالک سازمان انجام می‌شود. محتوای منقضی یا خارج از بازه نمایش، در صفحه عمومی قابل مشاهده نیست.</p>
    </main>
  );
}
