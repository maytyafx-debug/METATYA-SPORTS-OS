"use client";

import { useEffect, useState } from "react";

type RegistrationRow = { id: string; event_id: string; member_id: string; member: { full_name: string; membership_number: string | null } | null; status: "submitted" | "approved" | "rejected" | "withdrawn"; applicant_note: string | null; decision_note: string | null; created_at: string; };

function toLocalDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

type EventRow = {
  id: string; title: string; event_date: string; status: string; is_public: boolean;
  registration_open: boolean; registration_deadline: string | null; max_participants: number | null;
};

export default function EventRegistrationManager() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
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
      if (payload.can_manage === true) {
        const registrationResponse = await fetch("/api/sports/event-registrations", { cache: "no-store" });
        const registrationPayload = await registrationResponse.json();
        if (!registrationResponse.ok) throw new Error(registrationPayload.error || "دریافت درخواست‌های ثبت‌نام ناموفق بود.");
        setRegistrations(registrationPayload.registrations ?? []);
      } else {
        setRegistrations([]);
      }
      setCapacity(Object.fromEntries(rows.map((event) => [event.id, event.max_participants == null ? "" : String(event.max_participants)])));
      setDeadlines(Object.fromEntries(rows.map((event) => [event.id, toLocalDateTimeInput(event.registration_deadline)])));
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

  async function reviewRegistration(registrationId: string, status: "approved" | "rejected") {
    setBusyId(registrationId);
    setMessage("");
    try {
      const response = await fetch("/api/sports/event-registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: registrationId, status, decision_note: decisionNotes[registrationId] ?? null }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت نتیجه بررسی ناموفق بود.");
      setMessage(status === "approved" ? "درخواست تأیید شد." : "درخواست رد شد.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه بررسی ناموفق بود.");
    } finally { setBusyId(""); }
  }

  if (loading) return <p className="public-empty-state">در حال دریافت رویدادها…</p>;
  if (!canManage) return <p className="public-empty-state">این بخش فقط برای مدیران دارای مجوز مدیریت رویداد فعال است.</p>;
  return (
    <div className="public-feed-list">
      {message && <p className="public-feed-card" role="status">{message}</p>}
      <section className="public-feed-card">
        <h2>صف بررسی درخواست‌های مسابقات</h2>
        {registrations.filter((item) => item.status === "submitted").length === 0
          ? <p className="public-empty-state">درخواست در انتظار بررسی وجود ندارد.</p>
          : registrations.filter((item) => item.status === "submitted").map((item) => (
            <article className="public-feed-card" key={item.id}>
              <h3>{events.find((event) => event.id === item.event_id)?.title || "مسابقه"}</h3>
              <p>ورزشکار: {item.member?.full_name ?? "پرونده عضو"} · شماره عضویت: {item.member?.membership_number || "ثبت نشده"}</p>
              <p>تاریخ درخواست: {new Date(item.created_at).toLocaleString("fa-IR")}</p>
              {item.applicant_note && <p>توضیحات ورزشکار: {item.applicant_note}</p>}
              <label htmlFor={"decision-" + item.id}>توضیح تصمیم (اختیاری)</label>
              <textarea id={"decision-" + item.id} maxLength={1000} rows={2} value={decisionNotes[item.id] ?? ""} onChange={(e) => setDecisionNotes((current) => ({ ...current, [item.id]: e.target.value }))} />
              <div className="public-hero-actions">
                <button type="button" disabled={busyId === item.id} onClick={() => void reviewRegistration(item.id, "approved")}>تأیید درخواست</button>
                <button type="button" disabled={busyId === item.id} onClick={() => void reviewRegistration(item.id, "rejected")}>رد درخواست</button>
              </div>
            </article>
          ))}
      </section>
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
