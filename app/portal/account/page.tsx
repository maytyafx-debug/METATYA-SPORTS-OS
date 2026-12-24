"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import DuesReceiptUpload from "./dues-receipt-upload";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; membership_number: string | null; category: string | null; status: string; membership_expires_at: string | null };
type Renewal = { id: string; status: string; note: string | null; review_note: string | null; created_at: string; reviewed_at: string | null };
type CompetitionResult = { id: string; competitionName: string; competitionDate: string; score: number | null; rank: number | null };
type IdentityDocument = { id: string; document_type: string; review_status: string; review_note: string | null; reviewed_at: string | null; created_at: string; signed_url: string | null; decisions?: Array<{from_status:string;to_status:string;note:string|null;created_at:string}> };
type HonorRecord = { id: string; title: string; honor_type: string; competition_name: string | null; achievement_year: number; medal_type: string | null; submission_status: string; review_note: string | null; evidence_url: string | null; created_at: string };
type RecordChangeRequest = { id: string; target_type: string; target_id: string; field_name: string; requested_value: { value: string | number | null }; reason: string; status: string; review_note: string | null; created_at: string };
type Payload = { error?: string; message?: string; linked?: boolean; member?: Member; renewalRequests?: Renewal[]; competitionResults?: CompetitionResult[]; request?: Renewal };

const statusLabel: Record<string, string> = {
  active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده",
  pending: "در انتظار بررسی", under_review: "در حال بررسی",
  approved: "تأییدشده", rejected: "ردشده", closed: "بسته‌شده", needs_reupload: "نیازمند بارگذاری مجدد", needs_info: "نیازمند تکمیل اطلاعات",
};

const documentTypeLabels: Record<string, string> = {
  national_id: "کارت ملی",
  birth_certificate: "شناسنامه",
  guardian_consent: "رضایت سرپرست",
  portrait: "عکس پرسنلی",
  other: "سایر مدارک",
};

const honorTypeLabels: Record<string, string> = {
  championship: "قهرمانی", cup: "جام و کاپ", medal: "مدال", title: "عنوان", achievement: "دستاورد",
};
const changeTargetLabels: Record<string, string> = { profile: "مشخصات پرونده", honor: "افتخار", result: "نتیجه مسابقه" };
const changeFieldLabels: Record<string, string> = {
  full_name: "نام و نام‌خانوادگی", sport_type: "رشته", category: "رده",
  title: "عنوان افتخار", competition_name: "نام مسابقه", achievement_year: "سال افتخار",
  achievement_level: "سطح افتخار", medal_type: "نوع مدال", description: "شرح",
  score: "امتیاز", rank: "رتبه", notes: "توضیحات نتیجه",
};
const correctionFields: Record<string, string[]> = {
  profile: ["full_name", "sport_type", "category"],
  honor: ["title", "competition_name", "achievement_year", "achievement_level", "medal_type", "description"],
  result: ["score", "rank", "notes"],
};

export default function AthleteAccountPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [requests, setRequests] = useState<Renewal[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [identityDocuments, setIdentityDocuments] = useState<IdentityDocument[]>([]);
  const [honors, setHonors] = useState<HonorRecord[]>([]);
  const [recordChangeRequests, setRecordChangeRequests] = useState<RecordChangeRequest[]>([]);
  const [honorType, setHonorType] = useState("achievement");
  const [honorTitle, setHonorTitle] = useState("");
  const [honorCompetition, setHonorCompetition] = useState("");
  const [honorYear, setHonorYear] = useState(String(new Date().getFullYear()));
  const [honorDate, setHonorDate] = useState("");
  const [honorLevel, setHonorLevel] = useState("provincial");
  const [honorMedal, setHonorMedal] = useState("");
  const [honorDescription, setHonorDescription] = useState("");
  const [honorEvidence, setHonorEvidence] = useState<File | null>(null);
  const [honorEvidenceKey, setHonorEvidenceKey] = useState(0);
  const [correctionTargetType, setCorrectionTargetType] = useState("profile");
  const [correctionTargetId, setCorrectionTargetId] = useState("");
  const [correctionField, setCorrectionField] = useState("full_name");
  const [correctionValue, setCorrectionValue] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [documentType, setDocumentType] = useState("national_id");
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentInputKey, setDocumentInputKey] = useState(0);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [linked, setLinked] = useState(false);
  const [managementAccess, setManagementAccess] = useState(false);

  const apiFetch = useCallback(async (method = "GET", body?: unknown): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": tenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch("/api/sports/member-self-service", {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (response.status === 401) {
      window.location.assign("/login?next=%2Fportal%2Faccount");
      throw new Error("برای ورود به پنل ورزشکاران وارد حساب شوید.");
    }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId]);

  const load = useCallback(async () => {
    const payload = await apiFetch();
    setLinked(Boolean(payload.linked));
    setMember(payload.member ?? null);
    setRequests(payload.renewalRequests ?? []);
    setCompetitionResults(payload.competitionResults ?? []);
    if (payload.linked) {
      const response = await fetch("/api/sports/member-identity-documents", {
        headers: { "x-tenant-id": tenantId }, cache: "no-store",
      });
      const documentsPayload = await response.json() as { error?: string; documents?: IdentityDocument[] };
      if (!response.ok) throw new Error(documentsPayload.error || "دریافت مدارک هویتی ناموفق بود.");
      setIdentityDocuments(documentsPayload.documents ?? []);
      const honorResponse = await fetch("/api/sports/member-honors", {
        headers: { "x-tenant-id": tenantId }, cache: "no-store",
      });
      const honorPayload = await honorResponse.json() as { error?: string; honors?: HonorRecord[] };
      if (!honorResponse.ok) throw new Error(honorPayload.error || "دریافت سوابق افتخار ناموفق بود.");
      setHonors(honorPayload.honors ?? []);
      const correctionResponse = await fetch("/api/sports/member-record-requests", {
        headers: { "x-tenant-id": tenantId }, cache: "no-store",
      });
      const correctionPayload = await correctionResponse.json() as { error?: string; requests?: RecordChangeRequest[] };
      if (!correctionResponse.ok) throw new Error(correctionPayload.error || "دریافت درخواست‌های اصلاح ناموفق بود.");
      setRecordChangeRequests(correctionPayload.requests ?? []);
    } else {
      setIdentityDocuments([]);
      setHonors([]);
      setRecordChangeRequests([]);
    }
    if (!payload.linked && payload.message) setMessage(payload.message);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/login?next=%2Fportal%2Faccount");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        const athleteRows = rows.filter((item) => item.role === "member");
        const hasManagementRole = rows.some((item) => ["owner", "admin", "staff"].includes(item.role));
        if (active) {
          setMemberships(athleteRows);
          setManagementAccess(hasManagementRole && athleteRows.length === 0);
          if (athleteRows.length === 1) setTenantId(athleteRows[0].tenant_id);
          if (!athleteRows.length && !hasManagementRole) {
            setMessage("حساب شما هنوز به‌عنوان عضو ورزشکار در سازمانی ثبت نشده است.");
          }
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "دریافت سازمان‌ها ناموفق بود.");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    void load().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
    });
    return () => { active = false; };
  }, [tenantId, load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const payload = await apiFetch("POST", { note });
      setNote("");
      await load();
      setMessage(payload.message || "درخواست ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت درخواست ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadIdentityDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documentFile) { setMessage("ابتدا فایل مدرک را انتخاب کنید."); return; }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.append("document_type", documentType);
      form.append("file", documentFile);
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        body: form,
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (response.status === 401) {
        window.location.assign("/login?next=%2Fportal%2Faccount");
        return;
      }
      if (!response.ok) throw new Error(payload.error || "بارگذاری مدرک ناموفق بود.");
      setDocumentFile(null);
      setDocumentInputKey((value) => value + 1);
      await load();
      setMessage(payload.message || "مدرک ثبت شد و در انتظار بررسی مدیر است.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بارگذاری مدرک ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function submitHonor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!honorTitle.trim()) { setMessage("عنوان سابقه را وارد کنید."); return; }
    setBusy(true); setMessage("");
    try {
      const form = new FormData();
      form.append("honor_type", honorType);
      form.append("title", honorTitle.trim());
      form.append("competition_name", honorCompetition.trim());
      form.append("achievement_year", honorYear);
      form.append("achievement_date", honorDate);
      form.append("achievement_level", honorLevel);
      form.append("medal_type", honorMedal);
      form.append("description", honorDescription.trim());
      if (honorEvidence) form.append("evidence", honorEvidence);
      const response = await fetch("/api/sports/member-honors", {
        method: "POST", headers: { "x-tenant-id": tenantId }, body: form, cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (response.status === 401) { window.location.assign("/login?next=%2Fportal%2Faccount"); return; }
      if (!response.ok) throw new Error(payload.error || "ثبت سابقه ناموفق بود.");
      setHonorTitle(""); setHonorCompetition(""); setHonorDescription(""); setHonorDate(""); setHonorMedal("");
      setHonorEvidence(null); setHonorEvidenceKey((value) => value + 1);
      await load();
      setMessage(payload.message || "سابقه برای بررسی مدیر ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت سابقه ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function submitCorrectionRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetId = correctionTargetId || (correctionTargetType === "profile" ? member?.id ?? "" : correctionTargetType === "honor" ? honors[0]?.id ?? "" : competitionResults[0]?.id ?? "");
    if (!targetId || !correctionValue.trim() || correctionReason.trim().length < 5) {
      setMessage("رکورد، مقدار پیشنهادی و دلیل درخواست را کامل کنید."); return;
    }
    const value = ["achievement_year", "rank", "score"].includes(correctionField) ? Number(correctionValue) : correctionValue.trim();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/member-record-requests", {
        method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ target_type: correctionTargetType, target_id: targetId, field_name: correctionField, value, reason: correctionReason.trim() }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (response.status === 401) { window.location.assign("/login?next=%2Fportal%2Faccount"); return; }
      if (!response.ok) throw new Error(payload.error || "ثبت درخواست اصلاح ناموفق بود.");
      setCorrectionValue(""); setCorrectionReason("");
      await load();
      setMessage(payload.message || "درخواست اصلاح ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت درخواست اصلاح ناموفق بود.");
    } finally { setBusy(false); }
  }

    if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;

  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/portal" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>ATHLETE SELF-SERVICE</small></span></Link>
        <div className="public-tracking-actions"><button type="button" className="button button-quiet" onClick={async () => { await createSupabaseBrowserClient().auth.signOut(); window.location.assign("/portal/login"); }}>خروج از حساب</button><Link href="/portal" className="public-admin-link">بازگشت به درگاه عمومی</Link></div>
      </header>
      <section className="public-section">
        <div className="public-section-heading"><span className="public-eyebrow">ATHLETE ACCOUNT</span><h1>پنل خدمات ورزشکار</h1><p>مشاهده پرونده، بارگذاری مدارک هویتی خصوصی و پیگیری درخواست‌های عضویت.</p></div>
        {managementAccess && memberships.length === 0 ? (
          <div className="notice" role="status">
            این حساب با نقش مدیریتی به سازمان متصل است و پنل خدمات ورزشکار برای حساب‌های دارای نقش «عضو ورزشکار» طراحی شده است.
            <div className="form-actions"><Link className="button button-primary" href="/login">ورود به سامانه مدیریت</Link></div>
          </div>
        ) : <>
        {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setMessage(""); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
        {tenantId && linked && member && <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">MEMBER PROFILE</span><h2>خلاصه پرونده</h2></div><span className="status-chip">{statusLabel[member.status] ?? member.status}</span></div>
            <div className="form-actions"><Link href="/portal/card" className="button button-primary">نمایش و چاپ کارت عضویت</Link></div>
            <article className="athlete-id-card" aria-label="کارت دیجیتال ورزشکار">
              <div className="athlete-id-card-top">
                <div className="athlete-id-brand"><span className="athlete-id-mark">M</span><span><strong>METATYA SPORT OS</strong><small>ILAM PROVINCIAL ATHLETE ID</small></span></div>
                <span className="athlete-id-type">کارت دیجیتال ورزشکار</span>
              </div>
              <div className="athlete-id-card-main">
                <div className="athlete-id-avatar" aria-hidden="true">{member.full_name.trim().slice(0, 1) || "و"}</div>
                <div className="athlete-id-primary"><small>نام و نام خانوادگی</small><strong>{member.full_name}</strong><span>شماره عضویت: {member.membership_number || "ثبت نشده"}</span></div>
                <span className="athlete-id-status">{statusLabel[member.status] ?? member.status}</span>
              </div>
              <div className="athlete-id-card-bottom">
                <div><small>رشته ورزشی</small><strong>{member.sport_type || "ثبت نشده"}</strong></div>
                <div><small>رده ورزشی</small><strong>{member.category || "ثبت نشده"}</strong></div>
                <div><small>اعتبار عضویت</small><strong>{member.membership_expires_at ? new Date(member.membership_expires_at + "T00:00:00").toLocaleDateString("fa-IR") : "ثبت نشده"}</strong></div>
              </div>
              <div className="athlete-id-watermark" aria-hidden="true">M</div>
            </article>
          </section>
          <DuesReceiptUpload tenantId={tenantId} />
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">COMPETITION HISTORY</span><h2>سوابق مسابقات و نتایج</h2></div><span className="status-chip">{competitionResults.length} نتیجه</span></div>
            {competitionResults.length ? <div className="table-wrap"><table><thead><tr><th>نام مسابقه</th><th>امتیاز</th><th>رتبه</th><th>تاریخ</th></tr></thead><tbody>{competitionResults.map((item) => <tr key={item.id}><td>{item.competitionName}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td><td>{new Date(item.competitionDate).toLocaleDateString("fa-IR")}</td></tr>)}</tbody></table></div> : <p className="empty-cell">هنوز نتیجه‌ای برای پرونده شما ثبت نشده است.</p>}
            <p className="module-note">این فهرست فقط از نتایجی ساخته می‌شود که به پرونده متصل به حساب شما تعلق دارند.</p>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">HONOR SUBMISSIONS</span><h2>ثبت و پیگیری سوابق افتخار</h2></div><span className="status-chip">{honors.length} سابقه</span></div>
            <p className="module-note">هر سابقه پس از ثبت در وضعیت انتظار بررسی قرار می‌گیرد. تأیید مدیر و انتشار عمومی دو مرحله جدا هستند؛ رکورد تأییدنشده افتخار رسمی محسوب نمی‌شود.</p>
            <form className="form-grid" onSubmit={submitHonor}>
              <label className="field"><span>نوع افتخار</span><select value={honorType} onChange={(event) => setHonorType(event.target.value)}><option value="championship">قهرمانی</option><option value="cup">جام و کاپ</option><option value="medal">مدال</option><option value="title">عنوان</option><option value="achievement">دستاورد</option></select></label>
              <label className="field"><span>عنوان سابقه</span><input required maxLength={200} value={honorTitle} onChange={(event) => setHonorTitle(event.target.value)} /></label>
              <label className="field"><span>نام مسابقه / رویداد</span><input maxLength={200} value={honorCompetition} onChange={(event) => setHonorCompetition(event.target.value)} /></label>
              <label className="field"><span>سال کسب</span><input required type="number" min={1900} max={2200} value={honorYear} onChange={(event) => setHonorYear(event.target.value)} /></label>
              <label className="field"><span>تاریخ دقیق (اختیاری)</span><input type="date" value={honorDate} onChange={(event) => setHonorDate(event.target.value)} /></label>
              <label className="field"><span>سطح</span><select value={honorLevel} onChange={(event) => setHonorLevel(event.target.value)}><option value="local">محلی</option><option value="provincial">استانی</option><option value="national">کشوری</option><option value="international">بین‌المللی</option></select></label>
              <label className="field"><span>مدال (در صورت وجود)</span><select value={honorMedal} onChange={(event) => setHonorMedal(event.target.value)}><option value="">بدون مدال</option><option value="gold">طلا</option><option value="silver">نقره</option><option value="bronze">برنز</option></select></label>
              <label className="field"><span>مدرک یا مستند (اختیاری، حداکثر ۸ مگابایت)</span><input key={honorEvidenceKey} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setHonorEvidence(event.target.files?.[0] ?? null)} /></label>
              <label className="field field-wide"><span>شرح و توضیحات</span><textarea rows={3} maxLength={3000} value={honorDescription} onChange={(event) => setHonorDescription(event.target.value)} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || honorTitle.trim().length < 3}>{busy ? "در حال ثبت…" : "ثبت سابقه برای بررسی"}</button></div>
            </form>
            <div className="record-list">{honors.length ? honors.map((item) => <article className="record-row" key={item.id}><div>
              <strong>{item.title}</strong><small>{honorTypeLabels[item.honor_type] ?? item.honor_type} · {item.competition_name || "بدون نام مسابقه"} · {item.achievement_year} · {item.medal_type ? ({gold:"طلا",silver:"نقره",bronze:"برنز"} as Record<string,string>)[item.medal_type] : "بدون مدال"}</small>
              <small>وضعیت بررسی: {statusLabel[item.submission_status] ?? item.submission_status}</small>
              {item.review_note && <small>یادداشت مدیر: {item.review_note}</small>}
              {item.evidence_url && <a href={item.evidence_url} target="_blank" rel="noreferrer">مشاهده مستند پیوست</a>}
            </div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">هنوز سابقه‌ای در پرونده شما ثبت نشده است.</p>}</div>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">RECORD CORRECTION</span><h2>درخواست اصلاح سوابق</h2></div><span className="status-chip">{recordChangeRequests.length} درخواست</span></div>
            <p className="module-note">برای تغییر مشخصات یا سابقه ثبت‌شده درخواست ارسال کنید. اصلاح فقط پس از تأیید مدیر روی پرونده رسمی اعمال می‌شود.</p>
            <form className="form-grid" onSubmit={submitCorrectionRequest}>
              <label className="field"><span>نوع رکورد</span><select value={correctionTargetType} onChange={(event) => { const value=event.target.value; setCorrectionTargetType(value); setCorrectionTargetId(""); setCorrectionField(correctionFields[value][0]); }}><option value="profile">مشخصات پرونده</option><option value="honor" disabled={!honors.length}>افتخار</option><option value="result" disabled={!competitionResults.length}>نتیجه مسابقه</option></select></label>
              <label className="field"><span>رکورد هدف</span><select value={correctionTargetId} onChange={(event) => setCorrectionTargetId(event.target.value)}><option value="">انتخاب رکورد</option>{correctionTargetType==="profile" ? member && <option value={member.id}>{member.full_name}</option> : correctionTargetType==="honor" ? honors.map((item)=><option key={item.id} value={item.id}>{item.title}</option>) : competitionResults.map((item)=><option key={item.id} value={item.id}>{item.competitionName} · {item.competitionDate}</option>)}</select></label>
              <label className="field"><span>فیلد مورد اصلاح</span><select value={correctionField} onChange={(event)=>setCorrectionField(event.target.value)}>{correctionFields[correctionTargetType].map((field)=><option key={field} value={field}>{changeFieldLabels[field]}</option>)}</select></label>
              <label className="field"><span>مقدار صحیح پیشنهادی</span><input required type={["achievement_year","rank","score"].includes(correctionField)?"number":"text"} value={correctionValue} onChange={(event)=>setCorrectionValue(event.target.value)} /></label>
              <label className="field field-wide"><span>دلیل درخواست</span><textarea required minLength={5} maxLength={1000} rows={3} value={correctionReason} onChange={(event)=>setCorrectionReason(event.target.value)} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !correctionValue.trim() || correctionReason.trim().length<5}>{busy ? "در حال ارسال…" : "ثبت درخواست اصلاح"}</button></div>
            </form>
            <div className="record-list">{recordChangeRequests.length ? recordChangeRequests.map((item)=><article className="record-row" key={item.id}><div>
              <strong>{changeTargetLabels[item.target_type] ?? item.target_type} · {changeFieldLabels[item.field_name] ?? item.field_name}</strong>
              <small>مقدار پیشنهادی: {String(item.requested_value?.value ?? "—")} · وضعیت: {statusLabel[item.status] ?? item.status}</small>
              <small>دلیل: {item.reason}</small>{item.review_note && <small>یادداشت مدیر: {item.review_note}</small>}
            </div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">درخواست اصلاحی ثبت نشده است.</p>}</div>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">IDENTITY DOCUMENTS</span><h2>مدارک هویتی و وضعیت بررسی</h2></div><span className="status-chip">{identityDocuments.length} مدرک</span></div>
            <p className="module-note">فایل‌ها در مخزن خصوصی ذخیره می‌شوند. فقط شما و مدیر مجاز همان سازمان به آن‌ها دسترسی دارند. تأیید مدرک با مدیر هیئت است.</p>
            <form className="form-grid" onSubmit={uploadIdentityDocument}>
              <label className="field"><span>نوع مدرک</span><select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
                <option value="national_id">کارت ملی</option><option value="birth_certificate">شناسنامه</option><option value="guardian_consent">رضایت سرپرست</option><option value="portrait">عکس پرسنلی</option><option value="other">سایر مدارک</option>
              </select></label>
              <label className="field"><span>انتخاب فایل (PDF یا تصویر، حداکثر ۱۰ مگابایت)</span><input key={documentInputKey} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !documentFile}>{busy ? "در حال ارسال…" : "بارگذاری مدرک خصوصی"}</button></div>
            </form>
            <div className="record-list">{identityDocuments.length ? identityDocuments.map((item) => <article className="record-row" key={item.id}>
              <div><strong>{documentTypeLabels[item.document_type] ?? item.document_type}</strong>
                <small>وضعیت: {statusLabel[item.review_status] ?? item.review_status}</small>
                {item.review_note && <small>توضیح مدیر: {item.review_note}</small>}
                {item.decisions?.map((decision,index)=><small key={`${item.id}-${index}`}>تاریخچه بررسی: {statusLabel[decision.from_status] ?? decision.from_status} ← {statusLabel[decision.to_status] ?? decision.to_status} · {new Date(decision.created_at).toLocaleDateString("fa-IR")} {decision.note ? `· ${decision.note}` : ""}</small>)}
                {item.signed_url && <a href={item.signed_url} target="_blank" rel="noreferrer">مشاهده امن فایل</a>}
              </div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time>
            </article>) : <p className="empty-cell">هنوز مدرکی برای پرونده شما بارگذاری نشده است.</p>}</div>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">MEMBERSHIP RENEWAL</span><h2>درخواست تمدید عضویت</h2></div></div>
            <p className="module-note">ارسال درخواست به‌تنهایی عضویت را تمدید نمی‌کند و پرداختی انجام نمی‌دهد. نتیجه پس از بررسی مدیر سازمان اعلام می‌شود.</p>
            <form className="form-grid" onSubmit={submit}>
              <label className="field field-wide"><span>توضیحات (اختیاری)</span><textarea maxLength={1000} rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || requests.some((item) => item.status === "pending" || item.status === "under_review")}>{busy ? "در حال ارسال…" : "ثبت درخواست تمدید"}</button></div>
            </form>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">REQUEST HISTORY</span><h2>سوابق درخواست‌ها</h2></div></div>
            <div className="record-list">{requests.length ? requests.map((item) => <article className="record-row" key={item.id}><div><strong>{statusLabel[item.status] ?? item.status}</strong><small>{item.note || "بدون توضیحات"}</small>{item.review_note && <small>نتیجه بررسی: {item.review_note}</small>}</div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">درخواستی ثبت نشده است.</p>}</div>
          </section>
        </>}
        {tenantId && !linked && <div className="notice">پرونده ورزشکاری هنوز به حساب شما متصل نشده است. برای اتصال، با مدیر سازمان تماس بگیرید.</div>}
        {message && <p className="public-form-message" role="status">{message}</p>}
        </>}
      </section>
    </main>
  );
}
