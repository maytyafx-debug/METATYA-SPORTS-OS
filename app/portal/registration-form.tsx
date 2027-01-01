"use client";

import { FormEvent, useEffect, useState } from "react";
import "./registration-glass.css";

type FormState = {
  fullName: string;
  sportType: string;
  sportCatalogueId: string;
  city: string;
  phone: string;
  isMinor: boolean;
  guardianName: string;
  guardianPhone: string;
  consent: boolean;
  website: string;
};

const initialState: FormState = {
  fullName: "", sportType: "", sportCatalogueId: "", city: "", phone: "", isMinor: false,
  guardianName: "", guardianPhone: "", consent: false, website: "",
};

// Enable only in an explicitly isolated/test deployment after privacy and storage checks.
const SUBMISSION_ENABLED = process.env.NEXT_PUBLIC_SPORTS_PUBLIC_REGISTRATION_ENABLED === "true";
type SportOption = { id: string; code: string; name_fa: string; name_en: string };
const fallbackSports = ["تیراندازی", "فوتبال", "والیبال", "بسکتبال", "بدنسازی", "شنا", "کشتی", "دوومیدانی"];
const OTHER_SPORT = "__other__";
const phonePattern = /^[0-9۰-۹٠-٩+()\-\s]{8,20}$/;

export default function RegistrationForm() {
  const [form, setForm] = useState<FormState>(initialState);
  const [sports, setSports] = useState<SportOption[]>([]);
  const [otherSport, setOtherSport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-catalogue", { cache: "no-store" })
      .then(async response => {
        const payload = await response.json() as { catalogue?: SportOption[] };
        if (active && response.ok) setSports(payload.catalogue ?? []);
      })
      .catch(() => {
        // The built-in list and manual entry keep the form usable without the catalogue.
      });
    return () => { active = false; };
  }, []);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  const sportNames = sports.length ? sports.map(item => item.name_fa) : fallbackSports;

  function chooseSport(value: string) {
    setOtherSport(value === OTHER_SPORT);
    const found = sports.find(item => item.name_fa === value);
    setForm(current => ({
      ...current,
      sportType: value === OTHER_SPORT ? "" : value,
      sportCatalogueId: found?.id ?? "",
    }));
  }

  function validate() {
    if (form.fullName.trim().length < 2) return "نام و نام خانوادگی را وارد کنید.";
    if (!phonePattern.test(form.phone.trim())) return "شماره تماس معتبر وارد کنید.";
    if (form.sportType.trim().length < 2) return "رشته ورزشی را انتخاب کنید.";
    if (form.city.trim().length < 2) return "شهرستان محل سکونت را وارد کنید.";
    if (form.isMinor && form.guardianName.trim().length < 2) return "نام ولی یا سرپرست را وارد کنید.";
    if (form.isMinor && !phonePattern.test(form.guardianPhone.trim())) return "شماره تماس ولی یا سرپرست را بررسی کنید.";
    if (!form.consent) return "برای ارسال، تأیید رضایت لازم است.";
    return "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!SUBMISSION_ENABLED || busy) return;
    setSuccess(false);
    const error = validate();
    if (error) {
      setMessage(error);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/public/sports-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          guardianName: form.isMinor ? form.guardianName : "",
          guardianPhone: form.isMinor ? form.guardianPhone : "",
          guardianConsent: form.isMinor && form.consent,
        }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "ارسال درخواست انجام نشد.");
      setForm(initialState);
      setOtherSport(false);
      setSuccess(true);
      setMessage(payload.message || "درخواست شما ثبت شد و پس از بررسی مسئول مربوط پیگیری می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارتباط با سامانه برقرار نشد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="public-form glass-registration" onSubmit={submit}>
      <div className="public-form-title"><strong>ثبت‌نام سریع ورزشکار</strong><span>همه موارد ستاره‌دار الزامی است</span></div>

      <section className="public-registration-step">
        <label>نام و نام خانوادگی *<input required minLength={2} maxLength={120} value={form.fullName} onChange={event => update("fullName", event.target.value)} autoComplete="name" /></label>
        <label>شماره تماس *<input required type="tel" inputMode="tel" maxLength={20} value={form.phone} onChange={event => update("phone", event.target.value)} autoComplete="tel" /></label>
        <label>رشته ورزشی *
          <select required value={otherSport ? OTHER_SPORT : form.sportType} onChange={event => chooseSport(event.target.value)}>
            <option value="">انتخاب کنید</option>
            {sportNames.map(name => <option key={name} value={name}>{name}</option>)}
            <option value={OTHER_SPORT}>سایر</option>
          </select>
        </label>
        {otherSport && <label>نام رشته *<input required minLength={2} maxLength={100} value={form.sportType} onChange={event => update("sportType", event.target.value)} /></label>}
        <label>شهرستان *<input required minLength={2} maxLength={100} value={form.city} onChange={event => update("city", event.target.value)} /></label>

        <label className="public-check"><input type="checkbox" checked={form.isMinor} onChange={event => {
          // Consent wording changes with age, so it must be given again.
          setForm(current => ({ ...current, isMinor: event.target.checked, consent: false }));
        }} /><span>ورزشکار زیر ۱۸ سال است</span></label>
        {form.isMinor && <>
          <label>نام ولی یا سرپرست *<input required minLength={2} maxLength={120} value={form.guardianName} onChange={event => update("guardianName", event.target.value)} /></label>
          <label>شماره تماس ولی یا سرپرست *<input required type="tel" inputMode="tel" maxLength={20} value={form.guardianPhone} onChange={event => update("guardianPhone", event.target.value)} /></label>
        </>}

        <label className="public-check"><input required type="checkbox" checked={form.consent} onChange={event => update("consent", event.target.checked)} /><span>{form.isMinor
          ? "ولی یا سرپرست قانونی هستم و با ثبت این درخواست و تماس برای پیگیری آن موافقم."
          : "با تماس برای پیگیری این درخواست موافقم."}</span></label>
      </section>

      <label className="public-honeypot" aria-hidden="true">وب‌سایت<input tabIndex={-1} autoComplete="off" value={form.website} onChange={event => update("website", event.target.value)} /></label>
      {!SUBMISSION_ENABLED && <p className="public-form-message" role="status">ارسال درخواست فعلاً فعال نیست و پس از تکمیل بررسی‌های حفاظت داده فعال می‌شود.</p>}
      <div className="public-registration-actions">
        <button className="public-primary-action public-submit" disabled={busy || !SUBMISSION_ENABLED}>{busy ? "در حال ثبت…" : "ثبت‌نام"}</button>
      </div>
      {message && <p className={success ? "public-form-message success" : "public-form-message"} role="status">{message}</p>}
    </form>
  );
}
