"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type EventItem = { id: string; title: string; sport_type: string | null; event_date: string; location: string | null; status: string; is_public: boolean };
type ResultItem = { id: string; event_id: string; score: number | null; rank: number | null; created_at: string; is_public: boolean };

export default function PublicationManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [events, setEvents] = useState<EventItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async (activeTenant: string) => {
    if (!activeTenant) return;
    const headers = { "x-tenant-id": activeTenant };
    const [eventResponse, resultResponse] = await Promise.all([
      fetch("/api/sports/events", { headers, cache: "no-store" }),
      fetch("/api/sports/results", { headers, cache: "no-store" }),
    ]);
    const [eventPayload, resultPayload] = await Promise.all([eventResponse.json(), resultResponse.json()]);
    if (eventResponse.status === 401 || resultResponse.status === 401) { router.replace("/login"); return; }
    if (!eventResponse.ok) throw new Error(eventPayload.error || "دریافت رویدادها ناموفق بود.");
    if (!resultResponse.ok) throw new Error(resultPayload.error || "دریافت نتایج ناموفق بود.");
    setEvents(eventPayload.events ?? []);
    setResults(resultPayload.results ?? []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active").eq("sports_tenants.slug", "ilam-shooting");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[])
          .filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("این حساب عضویت فعال با نقش مدیر یا مالک در هیئت تیراندازی استان ایلام ندارد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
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

  async function setPublication(type: "event" | "result", id: string, publish: boolean) {
    const key = type + ":" + id;
    setBusy(key); setMessage("");
    try {
      const response = await fetch("/api/sports/publication", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ type, id, publish }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار انجام نشد.");
      await load(tenantId);
      setMessage(publish ? "محتوا برای نمایش عمومی تأیید شد." : "نمایش عمومی محتوا لغو شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطا در تغییر وضعیت انتشار.");
    } finally { setBusy(""); }
  }

  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">PUBLICATION CONTROL</span><h1>مدیریت انتشار عمومی</h1><p>رویدادها و نتایج فقط با تأیید مدیر سازمان در درگاه عمومی نمایش داده می‌شوند.</p></div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
      {!tenantId && memberships.length === 0 && !loading && <p>دسترسی مدیریتی برای این حساب یافت نشد.</p>}
      {loading ? <p>در حال دریافت اطلاعات…</p> : tenantId ? <>
        <section className="admin-inquiry-section">
          <h2>رویدادها و برنامه‌ها</h2>
          {events.length === 0 ? <p>رویدادی برای این سازمان ثبت نشده است.</p> : events.map((item) => (
            <article className="admin-inquiry-card" key={item.id}>
              <div><strong>{item.title}</strong><p>{item.sport_type || "رشته ثبت نشده"} · {new Date(item.event_date).toLocaleString("fa-IR")} · {item.location || "محل اعلام نشده"}</p></div>
              <button disabled={busy === "event:" + item.id} onClick={() => void setPublication("event", item.id, !item.is_public)}>{busy === "event:" + item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>
              <small>{item.is_public ? "منتشرشده" : "پیش‌نویس داخلی"}</small>
            </article>
          ))}
        </section>
        <section className="admin-inquiry-section">
          <h2>نتایج ثبت‌شده</h2>
          <p>نام و مشخصات ورزشکار در درگاه عمومی منتشر نمی‌شود؛ فقط عنوان رویداد، رشته، امتیاز و رتبه قابل نمایش است.</p>
          {results.length === 0 ? <p>نتیجه‌ای برای این سازمان ثبت نشده است.</p> : results.map((item) => (
            <article className="admin-inquiry-card" key={item.id}>
              <div><strong>نتیجه رویداد · {item.event_id.slice(0, 8)}</strong><p>امتیاز: {item.score ?? "ثبت نشده"} · رتبه: {item.rank ?? "ثبت نشده"}</p></div>
              <button disabled={busy === "result:" + item.id} onClick={() => void setPublication("result", item.id, !item.is_public)}>{busy === "result:" + item.id ? "در حال ثبت…" : item.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>
              <small>{item.is_public ? "منتشرشده" : "پیش‌نویس داخلی"}</small>
            </article>
          ))}
        </section>
      </> : memberships.length > 1 ? <p>برای ادامه یک سازمان را انتخاب کنید.</p> : null}
    </main>
  );
}
