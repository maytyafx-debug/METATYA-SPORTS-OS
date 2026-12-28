"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type IdentityDocument = {
  id: string;
  member_id: string;
  document_type: string;
  original_file_name: string | null;
  file_size: number;
  review_status: "pending" | "approved" | "rejected" | "needs_reupload";
  review_note: string | null;
  created_at: string;
  signed_url: string | null;
  decisions?: Array<{ id: string; from_status: string; to_status: string; note: string | null; created_at: string }>;
};

type Props = {
  tenantId: string;
  memberId: string;
  memberName: string;
  isMinor: boolean;
  guardianConsent: boolean;
  onEligibilityChange: (memberId: string, eligible: boolean) => void;
};

const labels: Record<string, string> = {
  national_id: "کارت ملی",
  birth_certificate: "شناسنامه",
  guardian_consent: "رضایت سرپرست قانونی",
  portrait: "عکس پرسنلی",
  other: "سایر مدارک",
};
const statusLabels: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأییدشده",
  rejected: "ردشده",
  needs_reupload: "نیازمند بارگذاری مجدد",
};

export default function InquiryIdentityDocuments({
  tenantId, memberId, memberName, isMinor, guardianConsent, onEligibilityChange,
}: Props) {
  const [documents, setDocuments] = useState<IdentityDocument[]>([]);
  const [documentType, setDocumentType] = useState("national_id");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const eligible = useMemo(() => {
    const identityApproved = documents.some((item) =>
      ["national_id", "birth_certificate"].includes(item.document_type) && item.review_status === "approved",
    );
    const guardianApproved = documents.some((item) =>
      item.document_type === "guardian_consent" && item.review_status === "approved",
    );
    return identityApproved && (!isMinor || (guardianConsent && guardianApproved));
  }, [documents, isMinor, guardianConsent]);

  const load = useCallback(async () => {
    const response = await fetch("/api/sports/member-identity-documents", {
      headers: { "x-tenant-id": tenantId },
      cache: "no-store",
    });
    const payload = await response.json() as { documents?: IdentityDocument[]; error?: string };
    if (!response.ok) throw new Error(payload.error || "دریافت مدارک پرونده ناموفق بود.");
    setDocuments((payload.documents ?? []).filter((item) => item.member_id === memberId));
  }, [tenantId, memberId]);

  useEffect(() => {
    let active = true;
    void load().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت مدارک ناموفق بود.");
    });
    return () => { active = false; };
  }, [load]);

  useEffect(() => {
    onEligibilityChange(memberId, eligible);
  }, [memberId, eligible, onEligibilityChange]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    if (file.size > 10 * 1024 * 1024) {
      setMessage("حجم فایل نباید بیش از ۱۰ مگابایت باشد.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.set("member_id", memberId);
      form.set("document_type", documentType);
      form.set("file", file);
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        body: form,
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || "بارگذاری مدرک ناموفق بود.");
      setFile(null);
      await load();
      setMessage(payload.message || "مدرک به همین پرونده افزوده شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بارگذاری مدرک ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function review(document: IdentityDocument, reviewStatus: "approved" | "rejected" | "needs_reupload") {
    const reason = reviewStatus === "approved" ? note.trim() : window.prompt("علت رد یا درخواست بارگذاری مجدد را وارد کنید:")?.trim();
    if (reason === undefined || (reviewStatus !== "approved" && (reason ?? "").length < 3)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ document_id: document.id, review_status: reviewStatus, note: reason ?? "" }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "ثبت نتیجه بررسی ناموفق بود.");
      await load();
      setMessage("نتیجه بررسی در سابقه همین پرونده ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه بررسی ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="content-panel" aria-label={"مدارک هویتی " + memberName}>
      <div className="section-heading">
        <div><span className="eyebrow">SAME MEMBERSHIP CASE</span><h3>مدارک همین پرونده</h3></div>
        <span className={eligible ? "status-chip status-active" : "status-chip"}>
          {eligible ? "مدارک لازم تأیید شده" : "در انتظار تکمیل / تأیید مدارک"}
        </span>
      </div>
      <form className="form-grid" onSubmit={upload}>
        <label className="field"><span>نوع مدرک</span>
          <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
            <option value="national_id">کارت ملی</option>
            <option value="birth_certificate">شناسنامه</option>
            <option value="guardian_consent">رضایت سرپرست قانونی</option>
            <option value="portrait">عکس پرسنلی</option>
            <option value="other">سایر مدارک</option>
          </select>
        </label>
        <label className="field"><span>فایل مدرک (PDF / JPG / PNG / WebP، حداکثر ۱۰ مگابایت)</span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        <label className="field"><span>یادداشت بررسی (اختیاری)</span>
          <input maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={!file || busy}>{busy ? "در حال انجام…" : "بارگذاری در همین پرونده"}</button>
          <button className="button button-quiet" type="button" onClick={() => void load()} disabled={busy}>بازخوانی مدارک</button>
        </div>
      </form>
      {documents.length ? <div className="record-list">
        {documents.map((document) => <article className="record-row" key={document.id}>
          <div>
            <strong>{labels[document.document_type] ?? document.document_type}</strong>
            <small>{document.original_file_name || "بدون نام فایل"} · {(document.file_size / 1024).toFixed(0)} کیلوبایت · {statusLabels[document.review_status] ?? document.review_status}</small>
            {document.review_note && <small>یادداشت: {document.review_note}</small>}
            {document.signed_url && <a href={document.signed_url} target="_blank" rel="noreferrer">مشاهده امن فایل</a>}
            <div className="form-actions">
              <button type="button" className="button button-primary" disabled={busy || document.review_status === "approved"} onClick={() => void review(document, "approved")}>تأیید مدرک</button>
              <button type="button" className="button button-quiet" disabled={busy} onClick={() => void review(document, "needs_reupload")}>درخواست بارگذاری مجدد</button>
              <button type="button" className="button button-quiet" disabled={busy} onClick={() => void review(document, "rejected")}>رد مدرک</button>
            </div>
            {document.decisions?.map((decision) => <small key={decision.id}>سابقه: {statusLabels[decision.from_status] ?? decision.from_status} ← {statusLabels[decision.to_status] ?? decision.to_status} · {new Date(decision.created_at).toLocaleDateString("fa-IR")}{decision.note ? " · " + decision.note : ""}</small>)}
          </div>
          <time>{new Date(document.created_at).toLocaleDateString("fa-IR")}</time>
        </article>)}
      </div> : <p className="empty-cell">هنوز مدرکی برای این پرونده بارگذاری نشده است.</p>}
      {isMinor && !guardianConsent && <p className="notice" role="status">درخواست ثبت‌شده فاقد تأیید سرپرست است؛ فعال‌سازی تا ثبت رضایت معتبر مسدود می‌ماند.</p>}
      {message && <p className="notice" role="status" aria-live="polite">{message}</p>}
    </section>
  );
}
