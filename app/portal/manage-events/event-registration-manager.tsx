"use client";

import { useEffect, useState } from "react";

type EventRow = {
  id: string; title: string; event_date: string; status: string; is_public: boolean;
  registration_open: boolean; registration_deadline: string | null; max_participants: number | null;
};

export default function EventRegistrationManager() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [capacity, setCapacity] = useState<Record<string, string>>({});
  const [deadlines, setDeadlines] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [canManage, setCanManage] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/sports/events", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "دریافت رویدادها ناموفق بود.");
      const rows: EventRow[] = payload.events ?? [];
      setCanManage(payload.can_manage === true);
      setEvents(rows);
      setCapacity(Object.fromEntries(rows.map((event) => [event.id, event.max_participants == null ? "" : String(event.max_participants)])));
      setDeadlines(Object.fromEntries(rows.map((event) => [event.id, event.registration_deadline ? new Date(event.registration_deadline).toISOString().slice(0, 16) : ""])));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "دریافت رویدادها ناموفق بود.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function update(event: EventRow, changes: Record<string, unknown>) {
    setBusyId(event.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/events", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: event.id, ...changes }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ذخیره تنظیمات ناموفق بود.");
      setMessage("تنظیمات رویداد ذخیره شد.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ذخیره تنظیمات ناموفق بود.");
    } finally { setBusyId(""); }
  }

  if (loading) return <p className="public-empty-state">در حال دریافت رویدادها…</p>;
  if (!canManage) return <p className="public-empty-state">این بخش فقط برای مدیران دارای مجوز مدیریت رویداد فعال است.</p>;
  return (
    <div className="public-feed-list">
      {message && <p className="public-feed-card" role="status">{message}</p>}
      {events.length === 0 ? <p className="public-empty-state">رویدادی برای مدیریت ثبت نشده است.</p> : events.map((event) => (
        <article className="public-feed-card" key={event.id}>
          <h2>{event.title}</h2>
          <p>{new Date(event.event_date).toLocaleString("fa-IR")} · {event.status}</p>
          <p>انتشار عمومی: {event.is_public ? "منتشرشده" : "پیش‌نویس"} · ثبت‌نام: {event.registration_open ? "باز" : "بسته"}</p>
          <label htmlFor={"capacity-" + event.id}>ظرفیت (خالی = بدون محدودیت)</label>
          <input id={"capacity-" + event.id} type="number" min="1" max="50000" value={capacity[event.id] ?? ""} onChange={(e) => setCapacity((current) => ({ ...current, [event.id]: e.target.value }))} />
          <label htmlFor={"deadline-" + event.id}>مهلت ثبت‌نام</label>
          <input id={"deadline-" + event.id} type="datetime-local" value={deadlines[event.id] ?? ""} onChange={(e) => setDeadlines((current) => ({ ...current, [event.id]: e.target.value }))} />
          <div className="public-hero-actions">
            <button type="button" disabled={busyId === event.id} onClick={() => void update(event, {
              is_public: true,
              registration_open: true,
              max_participants: capacity[event.id] ? Number(capacity[event.id]) : null,
              registration_deadline: deadlines[event.id] ? new Date(deadlines[event.id]).toISOString() : null,
            })}>{busyId === event.id ? "در حال ذخیره…" : "انتشار و بازکردن ثبت‌نام"}</button>
            <button type="button" disabled={busyId === event.id} onClick={() => void update(event, { registration_open: false })}>بستن ثبت‌نام</button>
            <button type="button" disabled={busyId === event.id} onClick={() => void update(event, { is_public: false, registration_open: false })}>لغو انتشار و بستن</button>
          </div>
        </article>
      ))}
    </div>
  );
}
