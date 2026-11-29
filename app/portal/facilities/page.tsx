"use client";

import { useEffect, useState } from "react";

type Facility = { id: string; name: string; facility_type: string; address: string | null; capacity: number | null; description: string | null; public_booking_enabled: boolean };
type Occupied = { starts_at: string; ends_at: string };

export default function PublicFacilitiesPage() {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [facilityId, setFacilityId] = useState("");
  const [occupied, setOccupied] = useState<Occupied[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ applicant_name: "", contact_phone: "", contact_email: "", starts_at: "", ends_at: "", attendee_count: "", purpose: "", privacy_consent: false });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch("/api/public/sports-facilities", { cache: "no-store", signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error("اماکن عمومی در دسترس نیستند."); return r.json(); })
      .then(data => { if (active) setFacilities(data.facilities ?? []); })
      .catch(e => {
        if (active && e instanceof Error && e.name !== "AbortError") {
          setMessage(e.message || "دریافت اماکن ناموفق بود.");
        }
      });
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    if (!facilityId || !form.starts_at || !form.ends_at) { setOccupied([]); return; }
    const startsAt = Date.parse(form.starts_at);
    const endsAt = Date.parse(form.ends_at);
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
      setOccupied([]);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setOccupied([]);
    const from = new Date(startsAt).toISOString();
    const to = new Date(endsAt).toISOString();
    const query = "?facility_id=" + encodeURIComponent(facilityId) + "&from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to);
    fetch("/api/public/sports-facilities" + query, { cache: "no-store", signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error("تقویم ظرفیت در دسترس نیست."); return r.json(); })
      .then(data => { if (active) setOccupied(data.occupied ?? []); })
      .catch(error => {
        if (active && !(error instanceof Error && error.name === "AbortError")) setOccupied([]);
      });
    return () => { active = false; controller.abort(); };
  }, [facilityId, form.starts_at, form.ends_at]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAt = Date.parse(form.starts_at);
    const endsAt = Date.parse(form.ends_at);
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt || startsAt < Date.now() || endsAt - startsAt > 8 * 60 * 60 * 1000) {
      setMessage("بازه زمانی باید معتبر، در آینده و حداکثر ۸ ساعت باشد.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/public/sports-facilities", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, facility_id: facilityId, starts_at: new Date(form.starts_at).toISOString(), ends_at: new Date(form.ends_at).toISOString(), attendee_count: form.attendee_count ? Number(form.attendee_count) : null }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت درخواست ناموفق بود.");
      setMessage(payload.message || "درخواست ثبت شد.");
      setForm({ applicant_name: "", contact_phone: "", contact_email: "", starts_at: "", ends_at: "", attendee_count: "", purpose: "", privacy_consent: false });
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت درخواست ناموفق بود."); }
    finally { setBusy(false); }
  }

  return <main className="public-portal" dir="rtl">
    <section className="public-section">
      <div className="public-section-heading"><span className="public-eyebrow">PUBLIC FACILITY SERVICES</span><h1>اماکن ورزشی و درخواست رزرو</h1><p>فقط اماکنی نمایش داده می‌شوند که مدیریت هیئت صراحتاً برای انتشار عمومی فعال کرده باشد. ارسال درخواست به معنی رزرو قطعی نیست.</p></div>
      {facilities.length === 0 ? <div className="public-empty-state"><strong>در حال حاضر مکان عمومیِ منتشرشده‌ای برای نمایش وجود ندارد.</strong></div> :
        <div className="public-service-grid">{facilities.map(f => <article className="public-service-card" key={f.id}><h2>{f.name}</h2><p>{f.facility_type}</p>{f.address && <p>{f.address}</p>}{f.description && <p>{f.description}</p>}<small>ظرفیت: {f.capacity ?? "اعلام نشده"} · {f.public_booking_enabled ? "ثبت درخواست فعال" : "ثبت درخواست غیرفعال"}</small></article>)}</div>}
    </section>
    <section className="public-registration">
      <div className="public-registration-copy"><span className="public-eyebrow">NON-BINDING REQUEST</span><h2>ارسال درخواست استفاده از مکان</h2><p>بازه‌های رزرو قطعی، تعمیرات و تعطیلی به‌صورت خلاصه نمایش داده می‌شوند؛ علت داخلی و اطلاعات درخواست‌دهندگان دیگر در تقویم عمومی دیده نمی‌شود.</p>
        {occupied.length > 0 && <div className="public-feed-card"><strong>بازه‌های غیرقابل رزرو</strong>{occupied.map((slot,i)=><p key={i}>{new Date(slot.starts_at).toLocaleString("fa-IR")} تا {new Date(slot.ends_at).toLocaleString("fa-IR")}</p>)}</div>}
      </div>
      <form className="public-registration-form" onSubmit={submit}>
        <label>مکان ورزشی<select required value={facilityId} onChange={e=>setFacilityId(e.target.value)}><option value="">انتخاب مکان</option>{facilities.filter(f=>f.public_booking_enabled).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>نام درخواست‌دهنده<input required minLength={2} maxLength={120} value={form.applicant_name} onChange={e=>setForm({...form,applicant_name:e.target.value})}/></label>
        <label>شماره تماس<input required minLength={8} maxLength={32} value={form.contact_phone} onChange={e=>setForm({...form,contact_phone:e.target.value})}/></label>
        <label>ایمیل (اختیاری)<input type="email" maxLength={254} value={form.contact_email} onChange={e=>setForm({...form,contact_email:e.target.value})}/></label>
        <label>شروع درخواستی<input type="datetime-local" required value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
        <label>پایان درخواستی<input type="datetime-local" required value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
        <label>تعداد شرکت‌کنندگان<input type="number" min={1} max={10000} value={form.attendee_count} onChange={e=>setForm({...form,attendee_count:e.target.value})}/></label>
        <label>توضیح درخواست<textarea maxLength={1000} value={form.purpose} onChange={e=>setForm({...form,purpose:e.target.value})}/></label>
        <label className="field-wide"><input type="checkbox" required checked={form.privacy_consent} onChange={e=>setForm({...form,privacy_consent:e.target.checked})}/> با ثبت و بررسی اطلاعات تماس و درخواست من موافقم.</label>
        <button className="public-primary-action" disabled={busy || facilities.filter(f=>f.public_booking_enabled).length===0}>{busy ? "در حال ثبت…" : "ارسال درخواست"}</button>
        {message && <p role="status" className="public-feed-muted">{message}</p>}
      </form>
    </section>
    <footer className="public-footer"><a href="/portal">بازگشت به درگاه عمومی ورزش استان ایلام</a></footer>
  </main>;
}
