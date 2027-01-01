"use client";

import { FormEvent, useEffect, useState } from "react";

type FormState = {
  fullName: string;
  sportType: string;
  sportCatalogueId: string;
  city: string;
  phone: string;
  isMinor: boolean;
  guardianName: string;
  guardianPhone: string;
  guardianConsent: boolean;
  consent: boolean;
  website: string;
};

const initialState: FormState = {
  fullName: "", sportType: "", sportCatalogueId: "", city: "", phone: "", isMinor: false,
  guardianName: "", guardianPhone: "", guardianConsent: false, consent: false, website: "",
};

// Public requests are enabled by default; deployments may explicitly disable them.
// Final membership approval remains a manager-only workflow on the server.
const SUBMISSION_ENABLED = process.env.NEXT_PUBLIC_SPORTS_PUBLIC_REGISTRATION_ENABLED !== "false";
type SportOption = { id: string; code: string; name_fa: string; name_en: string };
const quickSports = ["فوتبال", "والیبال", "بسکتبال", "بدنسازی", "شنا", "کشتی", "دوومیدانی", "تیراندازی"];

export default function RegistrationForm() {
  const [form, setForm] = useState<FormState>(initialState);
  const [sports, setSports] = useState<SportOption[]>([]);
  const [catalogueMessage, setCatalogueMessage] = useState("");
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [validationMessage, setValidationMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-catalogue", { cache: "no-store" })
      .then(async response => {
        const payload = await response.json() as { catalogue?: SportOption[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "دریافت فهرست رشته‌ها ناموفق بود.");
        if (active) setSports(payload.catalogue ?? []);
      })
      .catch(error => {
        if (active) setCatalogueMessage(error instanceof Error ? error.message : "فهرست رشته‌ها در دسترس نیست؛ می‌توانید رشته را دستی انتخاب کنید.");
      });
    return () => { active = false; };
  }, []);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  function chooseSport(name: string) {
    const found = sports.find(item => item.name_fa.trim() === name.trim());
    setForm(current => ({ ...current, sportType: found?.name_fa ?? name, sportCatalogueId: found?.id ?? "" }));
    setValidationMessage("");
  }

  function validateStep(currentStep: number) {
    if (currentStep === 1) {
      if (form.fullName.trim().length < 2) return "نام و نام خانوادگی را وارد کنید.";
      if (!/^[0-9۰-۹٠-٩+()\-\s]{8,20}$/.test(form.phone.trim())) return "شماره تماس معتبر وارد کنید.";
      if (form.sportType.trim().length < 2) return "رشته ورزشی را انتخاب یا وارد کنید.";
    }
    if (currentStep === 2) {
      if (form.city.trim().length < 2) return "شهرستان محل سکونت را وارد کنید.";
      if (form.isMinor && form.guardianName.trim().length < 2) return "نام ولی یا سرپرست قانونی را وارد کنید.";
      if (form.isMinor && !/^[0-9۰-۹٠-٩+()\-\s]{8,20}$/.test(form.guardianPhone.trim())) return "شماره تماس ولی یا سرپرست را بررسی کنید.";
    }
    return "";
  }

  function nextStep() {
    const error = validateStep(step);
    if (error) {
      setValidationMessage(error);
      return;
    }
    setValidationMessage("");
    setStep(value => Math.min(3, value + 1));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!SUBMISSION_ENABLED || busy) return;
    const stepError = validateStep(1) || validateStep(2);
    if (stepError) {
      setValidationMessage(stepError);
      setStep(validateStep(1) ? 1 : 2);
      return;
    }
    if (!form.consent || (form.isMinor && !form.guardianConsent)) {
      setValidationMessage("برای ارسال درخواست، تأیید اطلاعات و رضایت لازم است.");
      return;
    }
    setBusy(true);
    setMessage("");
    setSuccess(false);
    setValidationMessage("");
    try {
      const response = await fetch("/api/public/sports-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "ارسال درخواست انجام نشد.");
      setForm(initialState);
      setStep(1);
      setSuccess(true);
      setMessage(payload.message || "درخواست شما ثبت شد و پس از بررسی مسئول مربوط پیگیری می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارتباط با سامانه برقرار نشد.");
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string) => <div className="public-form-review-row"><span>{label}</span><strong>{value || "—"}</strong></div>;

  return (
    <form className="public-form" onSubmit={submit}>
      <div className="public-form-title"><strong>ثبت‌نام سریع ورزشکار</strong><span>فرم مشترک همه رشته‌های ورزشی</span></div>
      <div className="public-registration-progress" aria-label={`مرحله ${step} از ۳`}>
        <div className="public-registration-progress-label"><strong>مرحله {step} از ۳</strong><span>{step === 1 ? "اطلاعات پایه" : step === 2 ? "اطلاعات تکمیلی" : "بازبینی و ارسال"}</span></div>
        <div className="public-registration-progress-track">{[1, 2, 3].map(item => <span key={item} className={item <= step ? "is-active" : ""} />)}</div>
      </div>

      {step === 1 && <section className="public-registration-step">
        <label>نام و نام خانوادگی *<input required minLength={2} maxLength={120} value={form.fullName} onChange={event => update("fullName", event.target.value)} autoComplete="name" placeholder="نام کامل ورزشکار" /></label>
        <label>شماره تماس *<input required type="tel" inputMode="tel" maxLength={20} value={form.phone} onChange={event => update("phone", event.target.value)} autoComplete="tel" placeholder="شماره همراه برای پیگیری" /></label>
        <label>رشته ورزشی *</label>
        <select value={form.sportCatalogueId || "__custom__"} onChange={event => {
          const id = event.target.value;
          const selected = sports.find(item => item.id === id);
          if (selected) {
            setForm(current => ({ ...current, sportCatalogueId: selected.id, sportType: selected.name_fa }));
          } else {
            setForm(current => ({ ...current, sportCatalogueId: "" }));
          }
        }}>
          <option value="__custom__">انتخاب سریع / سایر رشته‌ها</option>
          {sports.map(item => <option key={item.id} value={item.id}>{item.name_fa}</option>)}
        </select>
        <div className="public-sport-quick-picks" aria-label="انتخاب سریع رشته‌های پرکاربرد">
          {quickSports.map(name => <button key={name} type="button" className={form.sportType === name ? "public-sport-chip is-selected" : "public-sport-chip"} onClick={() => chooseSport(name)}>{name}</button>)}
        </div>
        {!form.sportCatalogueId && <label>نام رشته انتخاب‌شده *<input required minLength={2} maxLength={100} value={form.sportType} onChange={event => update("sportType", event.target.value)} placeholder="مثلاً فوتبال، والیبال یا رشته دیگر" /></label>}
        {catalogueMessage && <small className="public-form-privacy">{catalogueMessage}</small>}
      </section>}

      {step === 2 && <section className="public-registration-step">
        <label>شهرستان محل سکونت *<input required minLength={2} maxLength={100} value={form.city} onChange={event => update("city", event.target.value)} placeholder="نام شهرستان" /></label>
        <label className="public-check"><input type="checkbox" checked={form.isMinor} onChange={event => {
          update("isMinor", event.target.checked);
          if (!event.target.checked) {
            update("guardianName", "");
            update("guardianPhone", "");
            update("guardianConsent", false);
          }
        }} /><span>ورزشکار زیر ۱۸ سال است</span></label>
        {form.isMinor && <>
          <div className="public-guardian-note">برای متقاضی زیر ۱۸ سال، اطلاعات و تأیید ولی یا سرپرست قانونی لازم است.</div>
          <label>نام و نام خانوادگی ولی یا سرپرست *<input required minLength={2} maxLength={120} value={form.guardianName} onChange={event => update("guardianName", event.target.value)} /></label>
          <label>شماره تماس ولی یا سرپرست *<input required type="tel" inputMode="tel" maxLength={20} value={form.guardianPhone} onChange={event => update("guardianPhone", event.target.value)} /></label>
        </>}
      </section>}

      {step === 3 && <section className="public-registration-step">
        <div className="public-form-review">
          {field("نام و نام خانوادگی", form.fullName)}
          {field("شماره تماس", form.phone)}
          {field("رشته ورزشی", form.sportType)}
          {field("شهرستان", form.city)}
          {field("وضعیت سنی", form.isMinor ? "زیر ۱۸ سال" : "۱۸ سال و بیشتر")}
          {form.isMinor && field("ولی یا سرپرست", form.guardianName)}
        </div>
        {form.isMinor && <label className="public-check"><input required type="checkbox" checked={form.guardianConsent} onChange={event => update("guardianConsent", event.target.checked)} /><span>به‌عنوان ولی یا سرپرست قانونی، با ارسال این درخواست موافقم.</span></label>}
        <label className="public-check"><input required type="checkbox" checked={form.consent} onChange={event => update("consent", event.target.checked)} /><span>اطلاعات را بررسی کرده‌ام و با استفاده از اطلاعات تماس برای پیگیری همین درخواست موافقم.</span></label>
        <small className="public-form-privacy">ارسال این فرم، درخواست اولیه است و به‌معنای تأیید نهایی عضویت نیست. اطلاعات تماس در صفحات عمومی نمایش داده نمی‌شود.</small>
      </section>}

      <label className="public-honeypot" aria-hidden="true">وب‌سایت<input tabIndex={-1} autoComplete="off" value={form.website} onChange={event => update("website", event.target.value)} /></label>
      {!SUBMISSION_ENABLED && <p className="public-form-message" role="status">ارسال درخواست فعلاً فعال نیست و پس از تکمیل بررسی‌های حفاظت داده فعال می‌شود.</p>}
      {validationMessage && <p className="public-form-message" role="alert">{validationMessage}</p>}
      <div className="public-registration-actions">
        {step > 1 && <button type="button" className="public-registration-back" disabled={busy} onClick={() => { setValidationMessage(""); setStep(value => value - 1); }}>مرحله قبل</button>}
        {step < 3
          ? <button type="button" className="public-primary-action public-submit" onClick={nextStep}>ادامه</button>
          : <button className="public-primary-action public-submit" disabled={busy || !SUBMISSION_ENABLED}>{busy ? "در حال ثبت…" : "ثبت درخواست و دریافت پیگیری"}</button>}
      </div>
      {message && <p className={success ? "public-form-message success" : "public-form-message"} role="status">{message}</p>}
    </form>
  );
}
