"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type IdentityDocument = {
  id: string;
  member_id: string;
  member_name: string | null;
  document_type: string;
  original_file_name: string | null;
  file_size: number;
  review_status: string;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  signed_url: string | null;
  decisions?: Array<{ id:string; from_status:string; to_status:string; note:string|null; created_at:string }>;
};
type MemberOption = { id: string; full_name: string; membership_number: string | null; status: string };
type Payload = { error?: string; documents?: IdentityDocument[]; members?: MemberOption[] };

const documentLabels: Record<string, string> = {
  national_id: "کارت ملی", birth_certificate: "شناسنامه",
  guardian_consent: "رضایت سرپرست", portrait: "عکس پرسنلی", other: "سایر مدارک",
};
const statusLabels: Record<string, string> = {
  pending: "در انتظار بررسی", approved: "تأییدشده",
  rejected: "ردشده", needs_reupload: "نیازمند بارگذاری مجدد",
};

export default function IdentityDocumentsAdminPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [documents, setDocuments] = useState<IdentityDocument[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [uploadMemberId, setUploadMemberId] = useState("");
  const [uploadType, setUploadType] = useState("national_id");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteEmailConfirmed, setInviteEmailConfirmed] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");

  const loadDocuments = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [documentsResponse, membersResponse] = await Promise.all([
        fetch("/api/sports/member-identity-documents", {
          headers: { "x-tenant-id": tenantId }, cache: "no-store",
        }),
        fetch("/api/sports/members", {
          headers: { "x-tenant-id": tenantId }, cache: "no-store",
        }),
      ]);
      const documentsPayload = await documentsResponse.json() as Payload;
      const membersPayload = await membersResponse.json() as Payload;
      if (!documentsResponse.ok) throw new Error(documentsPayload.error || "دریافت مدارک ناموفق بود.");
      if (!membersResponse.ok) throw new Error(membersPayload.error || "دریافت فهرست اعضا ناموفق بود.");
      setDocuments(documentsPayload.documents ?? []);
      const memberRows = membersPayload.members ?? [];
      setMembers(memberRows);
      setUploadMemberId((current) => memberRows.some((member) => member.id === current)
        ? current : memberRows.find((member) => member.status !== "active")?.id ?? memberRows[0]?.id ?? "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "دریافت مدارک ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Fidentity-documents"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[])
          .filter((row) => ["owner", "admin"].includes(row.role));
        if (active) {
          setMemberships(managers);
          if (!managers.length) setMessage("این بخش فقط برای مدیر مجاز سازمان در دسترس است.");
          else if (managers.length === 1) setTenantId(managers[0].tenant_id);
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => { void loadDocuments(); }, [loadDocuments]);

  async function inviteAthleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !uploadMemberId || !inviteEmailConfirmed || !inviteEmail.trim()) {
      setMessage("پرونده، ایمیل و تأیید تعلق ایمیل به ورزشکار الزامی است.");
      return;
    }
    setBusyId("invite");
    setMessage("");
    try {
      const response = await fetch("/api/sports/member-accounts/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          member_id: uploadMemberId,
          email: inviteEmail.trim(),
          email_ownership_confirmed: inviteEmailConfirmed,
        }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "دعوت حساب ورزشکار ارسال نشد.");
      setInviteEmail("");
      setInviteEmailConfirmed(false);
      setMessage(payload.message || "دعوت حساب ورزشکار ارسال شد. پس از پذیرش دعوت، کارت و بارگذاری مدرک در پنل او فعال می‌شود.");
      await loadDocuments();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ایجاد دسترسی ورزشکار ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!tenantId || !uploadMemberId || !uploadFile) {
      setMessage("پرونده عضو، نوع مدرک و فایل را انتخاب کنید.");
      return;
    }
    setBusyId("upload");
    setMessage("");
    try {
      const form = new FormData();
      form.set("member_id", uploadMemberId);
      form.set("document_type", uploadType);
      form.set("file", uploadFile);
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        body: form,
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "بارگذاری مدرک ناموفق بود.");
      setUploadFile(null);
      formElement.reset();
      await loadDocuments();
      setMessage(payload.message || "مدرک بارگذاری شد و در صف بررسی قرار گرفت.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بارگذاری مدرک ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  async function review(document: IdentityDocument, status: "approved" | "rejected" | "needs_reupload") {
    const promptText = status === "approved" ? "یادداشت تأیید (اختیاری):" : "علت رد یا درخواست بارگذاری مجدد را وارد کنید:";
    const note = window.prompt(promptText);
    if (note === null) return;
    if (status !== "approved" && note.trim().length < 3) {
      setMessage("برای رد یا درخواست بارگذاری مجدد، توضیح حداقل سه نویسه‌ای لازم است.");
      return;
    }
    setBusyId(document.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ document_id: document.id, review_status: status, note: note.trim() }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "ثبت نتیجه بررسی ناموفق بود.");
      await loadDocuments();
      setMessage("نتیجه بررسی ثبت شد و در سابقه تصمیم‌ها نگهداری می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه بررسی ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;

  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/admin" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>IDENTITY DOCUMENT REVIEW</small></span></Link>
        <Link href="/admin" className="public-admin-link">بازگشت به مدیریت</Link>
      </header>
      <section className="public-section">
        <div className="public-section-heading"><span className="public-eyebrow">MEMBERSHIP VERIFICATION</span><h1>بررسی مدارک هویتی ورزشکاران</h1><p>مدارک در مخزن خصوصی نگهداری می‌شوند؛ تصمیم هر مدرک با نام مدیر و زمان بررسی ثبت می‌شود.</p></div>
        {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((row) => <option key={row.tenant_id} value={row.tenant_id}>{row.sports_tenants?.name ?? row.tenant_id}</option>)}</select></label>}
        {tenantId && <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">MANAGER DOCUMENT INTAKE</span><h2>بارگذاری مدرک برای عضو</h2></div><span className="status-chip">مخزن خصوصی</span></div>
          <p className="module-note">مدیر مجاز می‌تواند مدارک تحویل‌شده را مستقیماً به پرونده موجود متصل کند؛ این کار حساب کاربری یا پرونده تکراری نمی‌سازد. هر مدرک پس از بارگذاری باید جداگانه بررسی و تأیید شود.</p>
          <form className="form-grid" onSubmit={uploadDocument}>
            <label className="field"><span>پرونده عضو</span><select required value={uploadMemberId} onChange={(event) => setUploadMemberId(event.target.value)}><option value="">انتخاب عضو</option>{members.map((member) => <option key={member.id} value={member.id}>{member.full_name} · {member.membership_number || "بدون شماره"} · {member.status === "active" ? "فعال" : "غیرفعال"}</option>)}</select></label>
            <label className="field"><span>نوع مدرک</span><select value={uploadType} onChange={(event) => setUploadType(event.target.value)}><option value="national_id">کارت ملی</option><option value="birth_certificate">شناسنامه</option><option value="guardian_consent">رضایت سرپرست</option><option value="portrait">عکس پرسنلی</option><option value="other">سایر مدارک</option></select></label>
            <label className="field"><span>فایل مدرک (PDF یا تصویر، حداکثر ۱۰ مگابایت)</span><input required type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} /></label>
            <div className="form-actions"><button className="button button-primary" type="submit" disabled={Boolean(busyId) || !members.length}>{busyId === "upload" ? "در حال بارگذاری…" : "بارگذاری در پرونده عضو"}</button></div>
          </form>
        </section>}
        {tenantId && <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">ATHLETE ACCOUNT ACCESS</span><h2>ایجاد دسترسی پنل ورزشکار</h2></div><span className="status-chip">دعوت امن</span></div>
          <p className="module-note">برای پرونده موجود، ایمیل خود ورزشکار را ثبت کنید. سامانه حساب جدید را با دعوت ایمیلی ایجاد و به همان پرونده متصل می‌کند؛ ورزشکار خودش دعوت را می‌پذیرد و رمز شخصی‌اش را تعیین می‌کند. پس از ورود، کارت دیجیتال و فرم بارگذاری کارت ملی برای او نمایش داده می‌شود.</p>
          <form className="form-grid" onSubmit={inviteAthleteAccount}>
            <label className="field"><span>پرونده ورزشکار</span><select required value={uploadMemberId} onChange={(event) => setUploadMemberId(event.target.value)}><option value="">انتخاب پرونده</option>{members.map((member) => <option key={member.id} value={member.id}>{member.full_name} · {member.membership_number || "بدون شماره"} · {member.status === "active" ? "فعال" : "غیرفعال"}</option>)}</select></label>
            <label className="field"><span>ایمیل شخصی ورزشکار</span><input required type="email" maxLength={254} autoComplete="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} /></label>
            <label className="public-check"><input type="checkbox" checked={inviteEmailConfirmed} onChange={(event) => setInviteEmailConfirmed(event.target.checked)} /><span>تأیید می‌کنم این ایمیل متعلق به همین ورزشکار است و برای دریافت دعوت در اختیار او قرار دارد.</span></label>
            <div className="form-actions"><button className="button button-primary" type="submit" disabled={Boolean(busyId) || !members.length || !inviteEmailConfirmed || !inviteEmail.trim()}>{busyId === "invite" ? "در حال ارسال دعوت…" : "ارسال دعوت و اتصال پرونده"}</button></div>
          </form>
        </section>}
        {tenantId && <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">PRIVATE DOCUMENT QUEUE</span><h2>صف مدارک</h2></div><span className="status-chip">{documents.length} مدرک</span></div>
          {loading ? <p className="empty-cell">در حال دریافت مدارک…</p> : documents.length ? <div className="record-list">
            {documents.map((document) => <article className="record-row" key={document.id}>
              <div>
                <strong>{document.member_name || "پرونده عضو"} — {documentLabels[document.document_type] ?? document.document_type}</strong>
                <small>وضعیت: {statusLabels[document.review_status] ?? document.review_status}</small>
                <small>نام فایل: {document.original_file_name || "بدون نام"} · {(document.file_size / 1024).toFixed(0)} کیلوبایت</small>
                {document.review_note && <small>یادداشت قبلی: {document.review_note}</small>}
                {document.decisions?.map((decision)=><small key={decision.id}>تاریخچه: {statusLabels[decision.from_status] ?? decision.from_status} ← {statusLabels[decision.to_status] ?? decision.to_status} · {new Date(decision.created_at).toLocaleDateString("fa-IR")} {decision.note ? `· ${decision.note}` : ""}</small>)}
                {document.signed_url && <a href={document.signed_url} target="_blank" rel="noreferrer">مشاهده امن مدرک (لینک موقت)</a>}
                <div className="form-actions">
                  <button type="button" className="button button-primary" disabled={Boolean(busyId)} onClick={() => void review(document, "approved")}>{busyId === document.id ? "در حال ثبت…" : "تأیید مدرک"}</button>
                  <button type="button" className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void review(document, "needs_reupload")}>درخواست بارگذاری مجدد</button>
                  <button type="button" className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void review(document, "rejected")}>رد مدرک</button>
                </div>
              </div>
              <time>{new Date(document.created_at).toLocaleDateString("fa-IR")}</time>
            </article>)}
          </div> : <p className="empty-cell">مدرکی برای بررسی ثبت نشده است.</p>}
          <div className="form-actions"><button type="button" className="button button-quiet" onClick={() => void loadDocuments()} disabled={loading}>به‌روزرسانی فهرست</button></div>
        </section>}
        {message && <p className="public-form-message" role="status">{message}</p>}
      </section>
    </main>
  );
}
