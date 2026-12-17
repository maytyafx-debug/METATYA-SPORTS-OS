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

type SportOption = { id: string; code: string; name_fa: string; name_en: string };

export default function RegistrationForm({ fixedSportType }: { fixedSportType?: string }) {
  const [form, setForm] = useState<FormState>(() => fixedSportType ? { ...initialState, sportType: fixedSportType } : initialState);
  const [sports, setSports] = useState<SportOption[]>([]);
  const [catalogueMessage, setCatalogueMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-catalogue", { cache: "no-store" })
      .then(async response => {
        const payload = await response.json() as { catalogue?: SportOption[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "دریافت فهرست رشته‌ها ناموفق بود.");
        if (!active) return;
        const catalogue = payload.catalogue ?? [];
        setSports(catalogue);
        if (fixedSportType) {
          const fixedSport = catalogue.find(item => item.name_fa.trim() === fixedSportType.trim());
          if (fixedSport) {
            setForm(current => ({ ...current, sportType: fixedSport.name_fa, sportCatalogueId: fixedSport.id }));
            setCatalogueMessage("");
          } else {
            setCatalogueMessage("رشته ثابت این صفحه در فهرست مرجع فعال نیست؛ ثبت درخواست تا اصلاح فهرست ممکن نیست.");
          }
        }
      })
      .catch(error => { if (active) setCatalogueMessage(error instanceof Error ? error.message : "فهرست رشته‌ها در دسترس نیست."); });
    return () => { active = false; };
  }, [fixedSportType]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setSuccess(false);
    try {
      const response = await fetch("/api/public/sports-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "ارسال درخواست انجام نشد.");
      setForm(fixedSportType
        ? { ...initialState, sportType: fixedSportType, sportCatalogueId: sports.find(item => item.name_fa.trim() === fixedSportType.trim())?.id ?? "" }
        : initialState);
      setSuccess(true);
      setMessage(payload.message || "درخواست شما ثبت شد و پس از بررسی پیگیری می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارتباط با سامانه برقرار نشد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="public-form" onSubmit={submit}>
      <div className="public-form-title"><strong>فرم درخواست</strong><span>فیلدهای ستاره‌دار الزامی هستند</span></div>
      <label>نام و نام خانوادگی متقاضی *<input required minLength={2} maxLength={120} value={form.fullName} onChange={(e) => update("fullName", e.target.value)} autoComplete="name" /></label>
      {fixedSportType ? (
        <div className="public-form-two">
          <label>رشته ورزشی<input value={fixedSportType} readOnly /></label>
          <label>شهرستان محل سکونت *<input required minLength={2} maxLength={100} value={form.city} onChange={(e) => update("city", e.target.value)} /></label>
        </div>
      ) : (
        <div className="public-form-two">
          <label>رشته ورزشی *<select value={form.sportCatalogueId} onChange={(e) => {
            const id = e.target.value;
            const selected = sports.find(item => item.id === id);
            update("sportCatalogueId", id);
            update("sportType", selected?.name_fa ?? "");
          }}><option value="">سایر / انتخاب دستی</option>{sports.map(item => <option key={item.id} value={item.id}>{item.name_fa}</option>)}</select></label>
          {!form.sportCatalogueId && <label>نام رشته یا حوزه ورزشی *<input required minLength={2} maxLength={100} value={form.sportType} onChange={(e) => update("sportType", e.target.value)} /></label>}
          <label>شهرستان محل سکونت *<input required minLength={2} maxLength={100} value={form.city} onChange={(e) => update("city", e.target.value)} /></label>
        </div>
      )}
      {catalogueMessage && <small className="public-form-privacy">{catalogueMessage}</small>}
      <label>شماره تماس برای پیگیری *<input required type="tel" inputMode="tel" maxLength={20} value={form.phone} onChange={(e) => update("phone", e.target.value)} autoComplete="tel" /></label>
      <label className="public-check"><input type="checkbox" checked={form.isMinor} onChange={(e) => update("isMinor", e.target.checked)} /><span>متقاضی زیر ۱۸ سال است</span></label>
      {form.isMinor && <>
        <div className="public-guardian-note">برای متقاضی زیر ۱۸ سال، ثبت درخواست باید توسط ولی یا سرپرست قانونی انجام شود.</div>
        <label>نام و نام خانوادگی ولی یا سرپرست *<input required minLength={2} maxLength={120} value={form.guardianName} onChange={(e) => update("guardianName", e.target.value)} /></label>
        <label>شماره تماس ولی یا سرپرست *<input required type="tel" inputMode="tel" maxLength={20} value={form.guardianPhone} onChange={(e) => update("guardianPhone", e.target.value)} /></label>
        <label className="public-check"><input required type="checkbox" checked={form.guardianConsent} onChange={(e) => update("guardianConsent", e.target.checked)} /><span>به‌عنوان ولی یا سرپرست قانونی، با ارسال این درخواست موافقم.</span></label>
      </>}
      <label className="public-check"><input required type="checkbox" checked={form.consent} onChange={(e) => update("consent", e.target.checked)} /><span>با استفاده از اطلاعات تماس برای پیگیری همین درخواست موافقم.</span></label>
      <label className="public-honeypot" aria-hidden="true">وب‌سایت<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} /></label>
      <button className="public-primary-action public-submit" disabled={busy || Boolean(fixedSportType && !form.sportCatalogueId)}>{busy ? "در حال ارسال…" : "ارسال درخواست"}</button>
      {message && <p className={success ? "public-form-message success" : "public-form-message"} role="status">{message}</p>}
      <small className="public-form-privacy">اطلاعات تماس و جزئیات درخواست در صفحات عمومی نمایش داده نمی‌شود.</small>
    </form>
  );
}
