"use client";

import { useCallback, useEffect, useState } from "react";

type EventItem = {
  id: string; title: string; sport_type: string | null; event_date: string;
  location: string | null; status: string; is_public: boolean;
};
type ResultItem = {
  id: string; event_id: string; score: number | null; rank: number | null;
  created_at: string; is_public: boolean;
};

export default function PublicationManagementPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const [eventResponse, resultResponse] = await Promise.all([
        fetch("/api/sports/events", { cache: "no-store" }),
        fetch("/api/sports/results", { cache: "no-store" }),
      ]);
      const eventPayload = await eventResponse.json();
      const resultPayload = await resultResponse.json();
      if (!eventResponse.ok) throw new Error(eventPayload.error || "دریافت رویدادها ناموفق بود.");
      if (!resultResponse.ok) throw new Error(resultPayload.error || "دریافت نتایج ناموفق بود.");
      setEvents(eventPayload.events ?? []);
      setResults(resultPayload.results ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطا در دریافت اطلاعات.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function setPublication(type: "event" | "result", id: string, publish: boolean) {
    const key = type + ":" + id;
    setBusy(key);
    setMessage("");
    try {
      const response = await fetch("/api/sports/publication", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, id, publish }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار انجام نشد.");
      await load();
      setMessage(publish ? "محتوا برای نمایش عمومی تأیید شد." : "نمایش عمومی محتوا لغو شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطا در تغییر وضعیت انتشار.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">PUBLICATION CONTROL</span><h1>مدیریت انتشار عمومی</h1><p>رویدادها و نتایج فقط با تأیید مدیر سازمان در درگاه عمومی نمایش داده می‌شوند.</p></div>
        <a href="/">بازگشت به داشبورد</a>
      </header>
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
      {loading ? <p>در حال دریافت اطلاعات…</p> : <>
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
      </>}
    </main>
  );
}
