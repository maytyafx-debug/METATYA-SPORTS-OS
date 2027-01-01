"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type TenantMembership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Announcement = {
  id: string; title: string; summary: string; body: string; category: "news" | "notice" | "general";
  starts_at: string | null; expires_at: string | null; is_public: boolean; published_at: string | null; created_at: string; image_url?: string | null;
};
const labels = { news: "خبر", notice: "اطلاعیه", general: "عمومی" };

type ApiPayload = { error?: string; announcements?: Announcement[]; announcement?: { id?: string }; image_url?: string | null };

async function readApiPayload(response: Response): Promise<ApiPayload> {
  const raw = await response.text();
  try {
    return JSON.parse(raw) as ApiPayload;
  } catch {
    const detail = raw.replace(/<[^>]*>/g, " ").split(String.fromCharCode(10)).join(" ").trim().slice(0, 180);
    throw new Error(
      `پاسخ سرویس معتبر نبود (HTTP ${response.status}${response.statusText ? " " + response.statusText : ""}). ${detail || "پاسخ خالی یا غیر JSON دریافت شد."}`
    );
  }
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

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/announcements", {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await readApiPayload(response);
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

  async function createAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          title, summary, body, category,
          starts_at: startsAt ? new Date(startsAt).toISOString() : null,
          expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "ثبت اطلاعیه انجام نشد.");
      let imageMessage = "";
      if (imageFile && payload.announcement?.id) {
        const form = new FormData();
        form.set("announcement_id", payload.announcement.id);
        form.set("file", imageFile);
        const imageResponse = await fetch("/api/sports/announcements/image", { method: "POST", headers: { "x-tenant-id": tenantId }, body: form });
        let imagePayload: ApiPayload = {};
        try {
          imagePayload = await readApiPayload(imageResponse);
        } catch (error) {
          imageMessage = " متن خبر ذخیره شد، اما پاسخ بارگذاری تصویر معتبر نبود: " + (error instanceof Error ? error.message : "خطای نامشخص");
        }
        if (!imageMessage && !imageResponse.ok) imageMessage = " متن خبر ذخیره شد، اما تصویر بارگذاری نشد: " + (imagePayload.error || "خطای نامشخص");
      }
      setTitle(""); setSummary(""); setBody(""); setStartsAt(""); setExpiresAt(""); setImageFile(null);
      const picker = document.getElementById("announcement-image") as HTMLInputElement | null; if (picker) picker.value = "";
      await load(tenantId);
      setMessage(imageMessage || "خبر/اطلاعیه ذخیره شد و تا زمان تأیید مدیر منتشر نخواهد شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت اطلاعیه ناموفق بود.");
    } finally { setSaving(false); }
  }

  async function togglePublish(item: Announcement) {
    setBusy(item.id); setMessage("");
    try {
      const response = await fetch("/api/sports/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: item.id, publish: !item.is_public }),
      });
      const payload = await readApiPayload(response);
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
        <h2>ثبت محتوای جدید</h2>
        <label>عنوان<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>خلاصه<input required minLength={3} maxLength={500} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
        <label>متن کامل<textarea required minLength={3} maxLength={12000} rows={6} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <label>تصویر خبر یا اطلاعیه (اختیاری، JPG/PNG/WebP/AVIF تا ۸ مگابایت)<input id="announcement-image" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></label>
        <label>دسته‌بندی<select value={category} onChange={(event) => setCategory(event.target.value as Announcement["category"])}><option value="notice">اطلاعیه</option><option value="news">خبر</option><option value="general">عمومی</option></select></label>
        <div className="announcement-dates"><label>شروع نمایش (اختیاری)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>پایان نمایش (اختیاری)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label></div>
        <button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیره پیش‌نویس"}</button>
      </form>}
      <section className="admin-inquiry-section">
        <h2>محتوای ثبت‌شده</h2>
        {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : items.length === 0 ? <p>هنوز محتوایی ثبت نشده است.</p> : items.map((item) => (
          <article className="admin-inquiry-card" key={item.id}>
            <div>{item.image_url && <img src={item.image_url} alt={"تصویر " + item.title} style={{ width: 180, maxHeight: 120, objectFit: "cover", borderRadius: 8 }} />}<strong>{item.title}</strong><p>{labels[item.category]} · {item.summary}</p><small>{item.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}</small></div>
            <button disabled={busy === item.id} onClick={() => void togglePublish(item)}>{busy === item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>
          </article>
        ))}
      </section>
    </main>
  );
}
