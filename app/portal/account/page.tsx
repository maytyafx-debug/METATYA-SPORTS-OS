"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; membership_number: string | null; category: string | null; status: string; membership_expires_at: string | null };
type Renewal = { id: string; status: string; note: string | null; review_note: string | null; created_at: string; reviewed_at: string | null };
type CompetitionResult = { id: string; competitionName: string; competitionDate: string; score: number | null; rank: number | null };
type IdentityDocument = { id: string; document_type: string; review_status: string; review_note: string | null; reviewed_at: string | null; created_at: string; signed_url: string | null };
type Payload = { error?: string; message?: string; linked?: boolean; member?: Member; renewalRequests?: Renewal[]; competitionResults?: CompetitionResult[]; request?: Renewal };

const statusLabel: Record<string, string> = {
  active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده",
  pending: "در انتظار بررسی", under_review: "در حال بررسی",
  approved: "تأییدشده", rejected: "ردشده", closed: "بسته‌شده", needs_reupload: "نیازمند بارگذاری مجدد",
};

const documentTypeLabels: Record<string, string> = {
  national_id: "کارت ملی",
  birth_certificate: "شناسنامه",
  guardian_consent: "رضایت سرپرست",
  portrait: "عکس پرسنلی",
  other: "سایر مدارک",
};

export default function AthleteAccountPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [requests, setRequests] = useState<Renewal[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [identityDocuments, setIdentityDocuments] = useState<IdentityDocument[]>([]);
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
    } else {
      setIdentityDocuments([]);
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
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">COMPETITION HISTORY</span><h2>سوابق مسابقات و نتایج</h2></div><span className="status-chip">{competitionResults.length} نتیجه</span></div>
            {competitionResults.length ? <div className="table-wrap"><table><thead><tr><th>نام مسابقه</th><th>امتیاز</th><th>رتبه</th><th>تاریخ</th></tr></thead><tbody>{competitionResults.map((item) => <tr key={item.id}><td>{item.competitionName}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td><td>{new Date(item.competitionDate).toLocaleDateString("fa-IR")}</td></tr>)}</tbody></table></div> : <p className="empty-cell">هنوز نتیجه‌ای برای پرونده شما ثبت نشده است.</p>}
            <p className="module-note">این فهرست فقط از نتایجی ساخته می‌شود که به پرونده متصل به حساب شما تعلق دارند.</p>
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
