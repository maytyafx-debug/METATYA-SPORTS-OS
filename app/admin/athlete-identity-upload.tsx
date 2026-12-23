"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Props = {
  tenantId: string;
  member: { id: string; full_name: string };
  onClose: () => void;
  onUploaded: () => void;
};

const documentOptions = [
  { value: "national_id", label: "کارت ملی" },
  { value: "birth_certificate", label: "شناسنامه" },
  { value: "guardian_consent", label: "رضایت سرپرست (برای زیر ۱۸ سال)" },
  { value: "portrait", label: "عکس پرسنلی" },
  { value: "other", label: "سایر مدارک" },
];
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

export default function AthleteIdentityUpload({ tenantId, member, onClose, onUploaded }: Props) {
  const [documentType, setDocumentType] = useState("national_id");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!file) {
      setError("ابتدا فایل مدرک را انتخاب کنید.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("حجم فایل نباید بیش از ۱۰ مگابایت باشد.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("member_id", member.id);
      form.append("document_type", documentType);
      form.append("file", file);
      const response = await fetch("/api/sports/member-identity-documents", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        body: form,
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.status === 401) {
        window.location.assign("/login?next=%2Fadmin");
        return;
      }
      if (!response.ok) throw new Error(payload.error || "بارگذاری مدرک ناموفق بود.");
      onUploaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "بارگذاری مدرک ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={() => { if (!busy) onClose(); }}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="identity-upload-title"
        className="modal-card"
        dir="rtl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="identity-upload-title">بارگذاری مدرک هویتی — {member.full_name}</h2>
        <p className="module-note">
          فایل در مخزن خصوصی ذخیره می‌شود. پس از بارگذاری، مدرک در صف «بررسی مدارک هویتی» قرار می‌گیرد.
        </p>
        <form className="form-grid" onSubmit={submit}>
          <label className="field">
            <span>نوع مدرک</span>
            <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
              {documentOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>فایل (PDF یا تصویر، حداکثر ۱۰ مگابایت)</span>
            <input type="file" accept={ACCEPT} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          {error && <p className="notice" role="alert">{error}</p>}
          <div className="form-actions">
            <button className="button button-primary" disabled={busy || !file}>
              {busy ? "در حال بارگذاری…" : "بارگذاری مدرک"}
            </button>
            <button type="button" className="button button-quiet" onClick={onClose} disabled={busy}>انصراف</button>
          </div>
        </form>
      </div>
    </div>
  );
}
