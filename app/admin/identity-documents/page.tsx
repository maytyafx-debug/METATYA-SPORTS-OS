"use client";

import { scopeMembershipsForUser } from "@/lib/tenancy/tenant-scope";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string; slug: string } | null };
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
type Payload = { error?: string; documents?: IdentityDocument[] };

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
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [memberFilter, setMemberFilter] = useState("");

  useEffect(() => {
    setMemberFilter(new URLSearchParams(window.location.search).get("member") ?? "");
  }, []);

  const loadDocuments = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const response = await fetch("/api/sports/member-identity-documents", {
        headers: { "x-tenant-id": tenantId }, cache: "no-store",
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "دریافت مدارک ناموفق بود.");
      setDocuments(payload.documents ?? []);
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
          .select("tenant_id,role,sports_tenants!inner(name,status,slug)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = scopeMembershipsForUser(user.email, (data ?? []) as unknown as Membership[])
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

  const visibleDocuments = documents.filter((item) => !memberFilter || item.member_id === memberFilter);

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
          <div className="section-heading"><div><span className="eyebrow">PRIVATE DOCUMENT QUEUE</span><h2>صف مدارک</h2></div><span className="status-chip">{visibleDocuments.length} مدرک</span></div>
          {memberFilter && <p className="module-note">نمایش مدارک یک ورزشکار · <a href="/admin/identity-documents">نمایش همه مدارک</a></p>}
          {loading ? <p className="empty-cell">در حال دریافت مدارک…</p> : visibleDocuments.length ? <div className="record-list">
            {visibleDocuments.map((document) => <article className="record-row" key={document.id}>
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
