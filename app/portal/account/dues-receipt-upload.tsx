"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Invoice = {
  id: string;
  period_label: string;
  amount: number | string;
  currency: string;
  due_date: string | null;
  status: "issued" | "paid";
  issued_at: string;
  receipt_storage_path: string | null;
  receipt_uploaded_at: string | null;
  receipt_original_file_name: string | null;
  receipt_signed_url: string | null;
};

type Payload = { error?: string; message?: string; invoices?: Invoice[] };

function amountLabel(value: number | string, currency: string) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `${amount.toLocaleString("fa-IR", { maximumFractionDigits: 4 })} ${currency}`.trim()
    : "مبلغ نامشخص";
}

export default function DuesReceiptUpload({ tenantId }: { tenantId: string }) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceId, setInvoiceId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/sports/member-dues-receipts", {
      headers: { "x-tenant-id": tenantId }, cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (response.status === 401) {
      window.location.assign("/login?next=%2Fportal%2Faccount");
      return;
    }
    if (!response.ok) throw new Error(payload.error || "دریافت صورتحساب‌ها ناموفق بود.");
    const rows = payload.invoices ?? [];
    setInvoices(rows);
    setInvoiceId((current) => rows.some((item) => item.id === current && item.status === "issued" && !item.receipt_storage_path)
      ? current
      : rows.find((item) => item.status === "issued" && !item.receipt_storage_path)?.id ?? "");
  }, [tenantId]);

  useEffect(() => {
    let active = true;
    void load().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت صورتحساب‌ها ناموفق بود.");
    }).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoiceId || !file) {
      setMessage("صورتحساب و فایل رسید را انتخاب کنید.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.append("invoice_id", invoiceId);
      form.append("file", file);
      const response = await fetch("/api/sports/member-dues-receipts", {
        method: "POST", headers: { "x-tenant-id": tenantId }, body: form, cache: "no-store",
      });
      const payload = await response.json() as Payload;
      if (response.status === 401) {
        window.location.assign("/login?next=%2Fportal%2Faccount");
        return;
      }
      if (!response.ok) throw new Error(payload.error || "ارسال رسید ناموفق بود.");
      setFile(null);
      setFileKey((value) => value + 1);
      await load();
      setMessage(payload.message || "رسید ارسال شد و در انتظار بررسی مدیر است.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارسال رسید ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <section className="content-panel"><p>در حال دریافت صورتحساب‌ها…</p></section>;

  const payable = invoices.filter((item) => item.status === "issued" && !item.receipt_storage_path);
  return (
    <section className="content-panel">
      <div className="section-heading">
        <div><span className="eyebrow">MEMBERSHIP DUES</span><h2>صورتحساب و ارسال رسید پرداخت</h2></div>
        <span className="status-chip">{invoices.length.toLocaleString("fa-IR")} صورتحساب</span>
      </div>
      <p className="module-note">فایل رسید فقط برای مدیران مجاز سازمان قابل مشاهده است. ارسال رسید به‌معنای تأیید پرداخت نیست؛ عضویت پس از تطبیق رسید و تأیید مدیر فعال می‌شود.</p>
      {payable.length > 0 ? (
        <form className="form-grid" onSubmit={submit}>
          <label className="field field-wide"><span>صورتحساب پرداخت‌شده</span>
            <select required value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)}>
              <option value="">انتخاب صورتحساب</option>
              {payable.map((item) => <option key={item.id} value={item.id}>{item.period_label} · {amountLabel(item.amount, item.currency)} · صدور {new Date(item.issued_at).toLocaleDateString("fa-IR")}</option>)}
            </select>
          </label>
          <label className="field field-wide"><span>فایل رسید (PDF، JPG، PNG یا WebP؛ حداکثر ۱۰ مگابایت)</span>
            <input key={fileKey} required type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <div className="form-actions"><button className="button button-primary" disabled={busy || !invoiceId || !file}>{busy ? "در حال ارسال…" : "ارسال رسید برای بررسی"}</button></div>
        </form>
      ) : <p className="empty-cell">صورتحساب پرداخت‌نشده‌ای که امکان دریافت رسید جدید داشته باشد وجود ندارد.</p>}
      <div className="record-list">
        {invoices.map((item) => <article className="record-row" key={item.id}>
          <div>
            <strong>{item.period_label} · {amountLabel(item.amount, item.currency)}</strong>
            <small>وضعیت صورتحساب: {item.status === "paid" ? "پرداخت توسط مدیر تأیید شده" : "در انتظار تطبیق پرداخت"}</small>
            {item.receipt_storage_path && <small>رسید بارگذاری شده: {item.receipt_original_file_name || "فایل رسید"} · {item.receipt_uploaded_at ? new Date(item.receipt_uploaded_at).toLocaleDateString("fa-IR") : ""} · در انتظار بررسی مدیر</small>}
            {item.receipt_signed_url && <a href={item.receipt_signed_url} target="_blank" rel="noreferrer">مشاهده رسید بارگذاری‌شده</a>}
          </div>
          <time>{new Date(item.issued_at).toLocaleDateString("fa-IR")}</time>
        </article>)}
      </div>
      {message && <p className="public-form-message" role="status" aria-live="polite">{message}</p>}
    </section>
  );
}
