"use client";

import { useEffect, useMemo, useState } from "react";

type FeedItem = { event_id: string; title: string; sport_type: string | null; event_date: string; location: string | null; registration_deadline: string | null; max_participants: number | null; active_registrations: number; capacity_available: boolean; };
type Registration = { id: string; event_id: string; status: "submitted" | "approved" | "rejected" | "withdrawn"; decision_note: string | null; created_at: string; };
const labels: Record<Registration["status"], string> = { submitted: "در انتظار بررسی", approved: "تأیید شده", rejected: "رد شده", withdrawn: "انصراف داده‌شده" };

export default function CompetitionRegistration() {
  const [events, setEvents] = useState<FeedItem[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [selected, setSelected] = useState("");
  const [applicantNote, setApplicantNote] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [feedResponse, registrationsResponse] = await Promise.all([
        fetch("/api/public/sports-registration-events", { cache: "no-store" }),
        fetch("/api/sports/event-registrations", { cache: "no-store" }),
      ]);
      const feed = await feedResponse.json();
      const own = await registrationsResponse.json();
      if (!feedResponse.ok) throw new Error(feed.error || "تقویم مسابقات در دسترس نیست.");
      if (!registrationsResponse.ok) throw new Error(own.error || "برای مشاهده و ثبت‌نام، ابتدا وارد حساب ورزشکار شوید.");
      setEvents((feed.events ?? []) as FeedItem[]);
      setRegistrations(own.registrations ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);
  const registeredIds = useMemo(() => new Set(registrations.filter((item) => item.status !== "withdrawn").map((item) => item.event_id)), [registrations]);

  async function withdraw(id: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/event-registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "withdrawn" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "پس‌گرفتن درخواست ناموفق بود.");
      setMessage("درخواست شما پس گرفته شد.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "پس‌گرفتن درخواست ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function submit() {
    if (!selected || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/event-registrations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: selected, applicant_note: applicantNote }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت درخواست ناموفق بود.");
      setApplicantNote("");
      setMessage("درخواست شما ثبت شد و پس از بررسی مسئول مسابقه، وضعیت آن در همین صفحه نمایش داده می‌شود.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت درخواست ناموفق بود.");
    } finally { setBusy(false); }
  }

  if (loading) return <p className="public-empty-state">در حال دریافت تقویم و سوابق ثبت‌نام…</p>;
  return (
    <div className="public-feed-list">
      {message && <p className="public-feed-card" role="status">{message}</p>}
      {events.length === 0 ? <p className="public-empty-state">رویداد منتشرشده‌ای برای ثبت‌نام وجود ندارد.</p> : (
        <div className="public-table-wrap"><table className="public-data-table">
          <thead><tr><th>مسابقه</th><th>رشته</th><th>تاریخ</th><th>محل</th><th>وضعیت درخواست</th></tr></thead>
          <tbody>{events.map((event) => {
            const registration = registrations.find((item) => item.event_id === event.event_id && item.status !== "withdrawn");
            return <tr key={event.event_id}><td>{event.title}</td><td>{event.sport_type || "—"}</td><td>{new Date(event.event_date).toLocaleDateString("fa-IR")}</td><td>{event.location || "اعلام نشده"}</td><td>{registration ? labels[registration.status] : event.capacity_available ? "ظرفیت باز" : "ظرفیت تکمیل"}</td></tr>;
          })}</tbody>
        </table></div>
      )}
      <section className="public-feed-card" aria-labelledby="competition-register-title">
        <h2 id="competition-register-title">ارسال درخواست شرکت در مسابقه</h2>
        <label htmlFor="competition-event">انتخاب رویداد</label>
        <select id="competition-event" value={selected} onChange={(event) => setSelected(event.target.value)}>
          <option value="">یک رویداد را انتخاب کنید</option>
          {events.filter((event) => !registeredIds.has(event.event_id) && event.capacity_available).map((event) => <option key={event.event_id} value={event.event_id}>{event.title} — {new Date(event.event_date).toLocaleDateString("fa-IR")}</option>)}
        </select>
        <label htmlFor="competition-note">توضیحات (اختیاری)</label>
        <textarea id="competition-note" maxLength={1000} rows={3} value={applicantNote} onChange={(event) => setApplicantNote(event.target.value)} />
        <button type="button" className="public-primary-action" disabled={!selected || busy} onClick={() => void submit()}>{busy ? "در حال ثبت…" : "ثبت درخواست شرکت"}</button>
        <small>ثبت درخواست به معنی تأیید قطعی شرکت نیست. نتیجه بررسی در همین پنل نمایش داده می‌شود.</small>
      </section>
      {registrations.length > 0 && <section className="public-feed-card"><h2>سوابق درخواست‌های من</h2><ul>{registrations.map((item) => <li key={item.id}>{events.find((event) => event.event_id === item.event_id)?.title || "رویداد"}{" — "}{labels[item.status]}{item.decision_note ? " — " + item.decision_note : ""}{item.status === "submitted" && <button type="button" disabled={busy} onClick={() => void withdraw(item.id)}>پس‌گرفتن درخواست</button>}</li>)}</ul></section>}
    </div>
  );
}
