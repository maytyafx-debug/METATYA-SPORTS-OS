"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Athlete = {
  id: string;
  full_name: string;
  sport_name: string;
  discipline: string | null;
  city: string | null;
  country_code: string;
  bio: string | null;
  career_started_year: number | null;
  achievements: string[];
  records: Array<{ label?: string; value?: string | number; unit?: string }>;
  sponsorship_pitch: string | null;
  verification_status: string;
};
type ApiMessage = { error?: string; athletes?: Athlete[]; athlete?: unknown; sponsor?: { verification_status: string } | null; contract?: unknown };

export default function MarketplacePage() {
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [sportFilter, setSportFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [fullName, setFullName] = useState("");
  const [sportName, setSportName] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [careerYear, setCareerYear] = useState("");
  const [achievementsText, setAchievementsText] = useState("");
  const [recordsText, setRecordsText] = useState("[]");
  const [city, setCity] = useState("");
  const [bio, setBio] = useState("");
  const [pitch, setPitch] = useState("");
  const [ageBand, setAgeBand] = useState("undisclosed");
  const [organizationName, setOrganizationName] = useState("");
  const [industry, setIndustry] = useState("");
  const [sponsorCity, setSponsorCity] = useState("");
  const [requestTarget, setRequestTarget] = useState<Athlete | null>(null);
  const [proposalTitle, setProposalTitle] = useState("پیشنهاد همکاری اسپانسری");
  const [proposalDetails, setProposalDetails] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadAthletes = useCallback(async () => {
    const params = new URLSearchParams();
    if (sportFilter.trim()) params.set("sport", sportFilter.trim());
    if (cityFilter.trim()) params.set("city", cityFilter.trim());
    const response = await fetch(`/api/marketplace/athletes?${params.toString()}`, { cache: "no-store" });
    const payload = await response.json() as ApiMessage;
    if (!response.ok) throw new Error(payload.error || "دریافت ورزشکاران ناموفق بود.");
    setAthletes(payload.athletes ?? []);
  }, [sportFilter, cityFilter]);

  useEffect(() => {
    void loadAthletes().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "خطای دریافت اطلاعات"));
    void createSupabaseBrowserClient().auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
  }, [loadAthletes]);

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createSupabaseBrowserClient().auth.signUp({ email, password });
      if (error) throw error;
      setSignedIn(Boolean(data.session));
      setMessage(data.session
        ? "حساب ساخته شد؛ اکنون می‌توانید پروفایل خود را تکمیل کنید."
        : "حساب ثبت شد. ایمیل تأیید را بررسی کنید، سپس وارد شوید و پروفایل بسازید.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت‌نام ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshSession() {
    const { data, error } = await createSupabaseBrowserClient().auth.getUser();
    if (error || !data.user) {
      setSignedIn(false);
      setMessage("هنوز وارد حساب نشده‌اید. ابتدا از صفحه ورود استفاده کنید.");
      return;
    }
    setSignedIn(true);
    setMessage("ورود تأیید شد؛ فرم پروفایل فعال است.");
  }

  async function saveAthlete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      let records: unknown;
      try { records = JSON.parse(recordsText); } catch { throw new Error("رکوردها باید JSON معتبر باشند."); }
      if (!Array.isArray(records)) throw new Error("رکوردها باید به‌صورت آرایه JSON وارد شوند.");
      const response = await fetch("/api/marketplace/athletes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName, sport_name: sportName, discipline, career_started_year: careerYear || null, achievements: achievementsText.split("،").map(value => value.trim()).filter(Boolean), records, city, bio, sponsorship_pitch: pitch, age_band: ageBand }),
      });
      const payload = await response.json() as ApiMessage;
      if (!response.ok) throw new Error(payload.error || "ذخیره پروفایل ناموفق بود.");
      setMessage(ageBand === "under_18"
        ? "پروفایل ثبت شد اما تا تکمیل رضایت سرپرست و بررسی مجاز، خصوصی و پیش‌نویس باقی می‌ماند."
        : "پروفایل ذخیره شد و پس از بررسی و تأیید متاتیا در فهرست عمومی نمایش داده می‌شود.");
      await loadAthletes();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطای ذخیره پروفایل");
    } finally {
      setBusy(false);
    }
  }

  async function saveSponsor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/marketplace/sponsors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization_name: organizationName, industry, city: sponsorCity }),
      });
      const payload = await response.json() as ApiMessage;
      if (!response.ok) throw new Error(payload.error || "ثبت اسپانسر ناموفق بود.");
      setMessage("پروفایل اسپانسر ثبت شد و در انتظار بررسی متاتیا است.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطای ثبت اسپانسر");
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestTarget) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/marketplace/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ athlete_id: requestTarget.id, proposal_title: proposalTitle, proposal_details: proposalDetails }),
      });
      const payload = await response.json() as ApiMessage;
      if (!response.ok) throw new Error(payload.error || "ارسال درخواست ناموفق بود.");
      setRequestTarget(null);
      setMessage("درخواست اسپانسری ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطای ارسال درخواست");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell grid">
      <section className="panel">
        <p className="muted">METATYA SPORTS OS / TALENT NETWORK</p>
        <h1 className="page-heading">بازار استعدادهای ورزشی</h1>
        <p className="muted">ورزشکاران از تمام رشته‌ها، شهرها و سطوح حرفه‌ای می‌توانند استعداد و سوابق خود را معرفی کنند و فرصت‌های همکاری را دنبال کنند.</p>
        <div className="stats">
          <div className="stat"><strong>{athletes.length}</strong><span className="muted">پروفایل عمومی قابل مشاهده</span></div>
          <div className="stat"><strong>همه رشته‌ها</strong><span className="muted">جست‌وجوی چندرشته‌ای</span></div>
        </div>
      </section>

      <section className="panel grid">
        <h2>کشف ورزشکاران</h2>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void loadAthletes().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "خطا")); }}>
          <div className="field"><label htmlFor="sport-filter">رشته ورزشی</label><input id="sport-filter" value={sportFilter} onChange={event => setSportFilter(event.target.value)} placeholder="مثلاً شنا، والیبال، کشتی"/></div>
          <div className="field"><label htmlFor="city-filter">شهر</label><input id="city-filter" value={cityFilter} onChange={event => setCityFilter(event.target.value)} placeholder="مثلاً ایلام"/></div>
          <div className="field"><button className="btn" disabled={busy}>جست‌وجو</button></div>
        </form>
        <div className="grid">
          {athletes.length === 0 && <p className="muted">در حال حاضر پروفایل عمومی منطبق با فیلترها پیدا نشد.</p>}
          {athletes.map(athlete => (
            <article className="list" key={athlete.id}>
              <div className="panel">
                <div className="topbar-inner">
                  <h3>{athlete.full_name}</h3>
                  <span className="muted">{athlete.verification_status === "verified" ? "تأییدشده" : "تأییدنشده"}</span>
                </div>
                <p><strong>{athlete.sport_name}</strong>{athlete.discipline ? ` — ${athlete.discipline}` : ""}{athlete.city ? ` · ${athlete.city}` : ""}</p>
                {athlete.bio && <p>{athlete.bio}</p>}
                {athlete.achievements?.length > 0 && <p className="muted">افتخارات: {athlete.achievements.join("، ")}</p>}
                {athlete.records?.length > 0 && <p className="muted">رکوردها: {athlete.records.map(record => `${record.label ?? "رکورد"}: ${record.value ?? "—"} ${record.unit ?? ""}`).join("، ")}</p>}
                {athlete.sponsorship_pitch && <p>{athlete.sponsorship_pitch}</p>}
                <button className="btn" type="button" onClick={() => setRequestTarget(athlete)}>درخواست اسپانسری</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {requestTarget && (
        <section className="panel grid">
          <h2>درخواست همکاری با {requestTarget.full_name}</h2>
          <form className="grid" onSubmit={sendRequest}>
            <div className="field"><label htmlFor="proposal-title">عنوان پیشنهاد</label><input id="proposal-title" required maxLength={180} value={proposalTitle} onChange={event => setProposalTitle(event.target.value)}/></div>
            <div className="field"><label htmlFor="proposal-details">شرح پیشنهاد</label><textarea id="proposal-details" rows={4} maxLength={3000} value={proposalDetails} onChange={event => setProposalDetails(event.target.value)}/></div>
            <div className="topbar-inner"><button className="btn" disabled={busy}>ارسال درخواست</button><button className="btn secondary" type="button" onClick={() => setRequestTarget(null)}>انصراف</button></div>
          </form>
        </section>
      )}

      <section className="panel grid">
        <h2>ورود و ثبت‌نام با ایمیل</h2>
        {!signedIn ? (
          <>
            <form className="form-grid" onSubmit={signUp}>
              <div className="field"><label htmlFor="account-email">ایمیل</label><input id="account-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/></div>
              <div className="field"><label htmlFor="account-password">رمز عبور</label><input id="account-password" type="password" minLength={8} autoComplete="new-password" required value={password} onChange={event => setPassword(event.target.value)}/></div>
              <div className="field"><button className="btn" disabled={busy}>ایجاد حساب جدید</button></div>
            </form>
            <p className="muted">اگر حساب دارید، از <Link href="/login">صفحه ورود</Link> وارد شوید و سپس «بررسی ورود» را انتخاب کنید.</p>
            <button className="btn secondary" type="button" onClick={() => void refreshSession()}>بررسی ورود</button>
          </>
        ) : <p>حساب شما وارد شده است. فرم‌های ساخت پروفایل فعال هستند.</p>}
      </section>

      {signedIn && (
        <>
          <section className="panel grid">
            <h2>ساخت پروفایل ورزشکار</h2>
            <form className="form-grid" onSubmit={saveAthlete}>
              <div className="field"><label htmlFor="athlete-name">نام نمایشی</label><input id="athlete-name" required maxLength={150} value={fullName} onChange={event => setFullName(event.target.value)}/></div>
              <div className="field"><label htmlFor="athlete-sport">رشته ورزشی</label><input id="athlete-sport" required maxLength={100} value={sportName} onChange={event => setSportName(event.target.value)} placeholder="هر رشته ورزشی"/></div>
              <div className="field"><label htmlFor="athlete-discipline">گرایش / ماده تخصصی</label><input id="athlete-discipline" maxLength={120} value={discipline} onChange={event => setDiscipline(event.target.value)}/></div>
              <div className="field"><label htmlFor="career-year">سال شروع فعالیت</label><input id="career-year" type="number" min="1900" max={new Date().getFullYear()} value={careerYear} onChange={event => setCareerYear(event.target.value)}/></div>
              <div className="field"><label htmlFor="athlete-city">شهر</label><input id="athlete-city" maxLength={120} value={city} onChange={event => setCity(event.target.value)}/></div>
              <div className="field"><label htmlFor="age-band">رده سنی</label><select id="age-band" value={ageBand} onChange={event => setAgeBand(event.target.value)}><option value="undisclosed">اعلام‌نشده</option><option value="under_18">زیر ۱۸ سال</option><option value="18_plus">۱۸ سال به بالا</option></select></div>
              <div className="field full"><label htmlFor="athlete-bio">معرفی و سوابق</label><textarea id="athlete-bio" rows={3} maxLength={2000} value={bio} onChange={event => setBio(event.target.value)}/></div>
              <div className="field full"><label htmlFor="athlete-achievements">افتخارات (با ویرگول فارسی جدا کنید)</label><textarea id="athlete-achievements" rows={2} maxLength={3000} value={achievementsText} onChange={event => setAchievementsText(event.target.value)}/></div>
              <div className="field full"><label htmlFor="athlete-records">رکوردها (آرایه JSON)</label><textarea id="athlete-records" rows={3} value={recordsText} onChange={event => setRecordsText(event.target.value)}/></div>
              <div className="field full"><label htmlFor="athlete-pitch">درخواست یا هدف اسپانسری</label><textarea id="athlete-pitch" rows={3} maxLength={2000} value={pitch} onChange={event => setPitch(event.target.value)}/></div>
              <div className="field full"><button className="btn" disabled={busy}>ذخیره پروفایل</button></div>
            </form>
            <p className="muted">برای افراد زیر ۱۸ سال، پروفایل به‌صورت پیش‌نویس و خصوصی می‌ماند تا رضایت سرپرست و بررسی حفاظتی تکمیل شود. اطلاعات تماس شخصی در پروفایل عمومی نمایش داده نمی‌شود.</p>
          </section>

          <section className="panel grid">
            <h2>ثبت‌نام به‌عنوان اسپانسر</h2>
            <form className="form-grid" onSubmit={saveSponsor}>
              <div className="field"><label htmlFor="sponsor-org">نام شرکت یا مجموعه</label><input id="sponsor-org" required maxLength={180} value={organizationName} onChange={event => setOrganizationName(event.target.value)}/></div>
              <div className="field"><label htmlFor="sponsor-industry">حوزه فعالیت</label><input id="sponsor-industry" maxLength={120} value={industry} onChange={event => setIndustry(event.target.value)}/></div>
              <div className="field"><label htmlFor="sponsor-city">شهر</label><input id="sponsor-city" maxLength={120} value={sponsorCity} onChange={event => setSponsorCity(event.target.value)}/></div>
              <div className="field full"><button className="btn" disabled={busy}>ثبت پروفایل اسپانسر</button></div>
            </form>
            <p className="muted">ارسال درخواست اسپانسری پس از تأیید هویت و پروفایل مجموعه توسط متاتیا فعال می‌شود.</p>
          </section>
        </>
      )}

      {message && <p className="status" role="status">{message}</p>}
    </main>
  );
}
