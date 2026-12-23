"use client";

import { scopeMembershipsForUser } from "@/lib/tenancy/tenant-scope";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { purposeLabel, type InvoicePurpose } from "@/lib/dues/purpose";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants?: { name: string; status: string; slug: string } | null;
};
type TariffStatus = "draft" | "active" | "archived";
type Tariff = {
  id: string;
  name: string;
  description: string | null;
  amount: number | string | null;
  currency: string | null;
  cadence_label: string | null;
  status: TariffStatus;
  config_suggestion_id: string | null;
  created_at: string;
  updated_at: string;
};
type SuggestedTariff = {
  id: string;
  name: string;
  description: string;
  amount: number;
  currency: string;
  cadence_label: null;
};
type Invoice = {
  id: string;
  member_id: string;
  tariff_id: string;
  period_label: string;
  amount: number | string;
  currency: string;
  due_date: string | null;
  status: "issued" | "paid" | "waived" | "void";
  purpose?: InvoicePurpose | null;
  renewal_request_id?: string | null;
  competition_registration_id?: string | null;
  issued_at: string;
  paid_at: string | null;
  receipt_reference: string | null;
  receipt_note: string | null;
  resolution_note: string | null;
  receipt_storage_path?: string | null;
  receipt_uploaded_at?: string | null;
  receipt_original_file_name?: string | null;
  receipt_signed_url?: string | null;
};
type Member = { id: string; full_name: string; membership_number: string | null; status: string; identity_review_status?: string | null };
type Payload = {
  error?: string;
  tariffs?: Tariff[];
  invoices?: Invoice[];
  members?: Member[];
  suggestions?: SuggestedTariff[];
  tariff?: Tariff;
  invoice?: Invoice;
};

type TariffForm = {
  name: string;
  description: string;
  amount: string;
  currency: string;
  cadence_label: string;
  status: TariffStatus;
};

const emptyTariff: TariffForm = { name: "", description: "", amount: "", currency: "", cadence_label: "", status: "draft" };
const tariffStatusLabel: Record<TariffStatus, string> = { draft: "پیش‌نویس", active: "فعال", archived: "بایگانی" };
const invoiceStatusLabel: Record<Invoice["status"], string> = { issued: "صادرشده / پرداخت‌نشده", paid: "پرداخت ثبت‌شده دستی", waived: "معاف‌شده", void: "باطل‌شده" };

function amountLabel(value: number | string | null, currency: string | null): string {
  if (value === null || value === "") return "مبلغ تعیین نشده";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "مبلغ نامعتبر";
  return `${amount.toLocaleString("fa-IR", { maximumFractionDigits: 4 })} ${currency ?? ""}`.trim();
}

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("fa-IR") : "تعیین نشده";
}

export default function DuesManagementPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedTariff[]>([]);
  const [newTariff, setNewTariff] = useState<TariffForm>(emptyTariff);
  const [editingId, setEditingId] = useState("");
  const [editingTariff, setEditingTariff] = useState<TariffForm>(emptyTariff);
  const [invoiceMember, setInvoiceMember] = useState("");
  const [invoiceTariff, setInvoiceTariff] = useState("");
  const [periodLabel, setPeriodLabel] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const selected = useMemo(() => memberships.find((item) => item.tenant_id === tenantId), [memberships, tenantId]);

  const apiFetch = useCallback(async (method = "GET", body?: unknown): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": tenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch("/api/sports/dues", {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (response.status === 401) {
      window.location.assign("/login?next=%2Fadmin%2Fdues");
      throw new Error("برای ورود به مدیریت شهریه، وارد حساب مجاز شوید.");
    }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId]);

  const load = useCallback(async () => {
    const payload = await apiFetch();
    setTariffs(payload.tariffs ?? []);
    setInvoices(payload.invoices ?? []);
    setMembers(payload.members ?? []);
    setSuggestions(payload.suggestions ?? []);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/login?next=%2Fadmin%2Fdues");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status,slug)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = scopeMembershipsForUser(user.email, (data ?? []) as unknown as Membership[]).filter((row) => row.role === "owner" || row.role === "admin");
        if (active) {
          setMemberships(rows);
          if (rows.length === 1) setTenantId(rows[0].tenant_id);
          if (rows.length === 0) setMessage("فقط مالک یا مدیر سازمان می‌تواند تعرفه و صورتحساب را مدیریت کند.");
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "دریافت سازمان‌های مجاز ناموفق بود.");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tenantId || !selected) return;
    let active = true;
    void load().then(() => { if (active) setMessage(""); }).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات شهریه ناموفق بود.");
    });
    return () => { active = false; };
  }, [tenantId, selected, load]);

  async function submitNewTariff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      await apiFetch("POST", {
        action: "create_tariff",
        name: newTariff.name,
        description: newTariff.description || null,
        amount: newTariff.amount || null,
        currency: newTariff.currency || null,
        cadence_label: newTariff.cadence_label || null,
      });
      setNewTariff(emptyTariff);
      await load();
      setMessage("تعرفه به‌صورت پیش‌نویس ثبت شد؛ تا فعال‌سازی مدیر، در صدور صورتحساب استفاده نمی‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت پیش‌نویس تعرفه ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function addSuggestion(item: SuggestedTariff) {
    setBusy(true); setMessage("");
    try {
      await apiFetch("POST", { action: "create_suggested_tariff", suggestion_id: item.id });
      await load();
      setMessage(`«${item.name}» به‌عنوان پیش‌نویس قابل‌ویرایش به سازمان افزوده شد؛ هنوز فعال یا صورتحساب نشده است.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "افزودن پیش‌نویس پیشنهادی ناموفق بود.");
    } finally { setBusy(false); }
  }

  function startEdit(item: Tariff) {
    setEditingId(item.id);
    setEditingTariff({
      name: item.name,
      description: item.description ?? "",
      amount: item.amount == null ? "" : String(item.amount),
      currency: item.currency ?? "",
      cadence_label: item.cadence_label ?? "",
      status: item.status,
    });
  }

  async function saveTariff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      await apiFetch("PATCH", {
        action: "update_tariff", id: editingId, ...editingTariff,
        description: editingTariff.description || null,
        amount: editingTariff.amount || null,
        currency: editingTariff.currency || null,
        cadence_label: editingTariff.cadence_label || null,
      });
      setEditingId(""); setEditingTariff(emptyTariff);
      await load();
      setMessage("تعرفه ویرایش شد و سابقهٔ تغییر در ممیزی نگهداری شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ویرایش تعرفه ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function issueInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      await apiFetch("POST", {
        action: "issue_invoice", member_id: invoiceMember, tariff_id: invoiceTariff,
        period_label: periodLabel, due_date: dueDate || null,
      });
      setPeriodLabel(""); setDueDate("");
      await load();
      setMessage("صورتحساب برای عضو انتخاب‌شده صادر شد؛ دوره دقیقاً همان است که مدیر وارد کرده است.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "صدور صورتحساب ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function resolveInvoice(item: Invoice, status: "paid" | "waived" | "void") {
    let receiptReference: string | null = null;
    let note: string | null = null;
    if (status === "paid") {
      if (!window.confirm("این گزینه پرداخت انجام نمی‌دهد؛ فقط پس از تطبیق واقعی رسید، وضعیت صورتحساب را دستی ثبت می‌کند. ادامه می‌دهید؟")) return;
      receiptReference = window.prompt("شناسه رسیدِ تطبیق‌شده را وارد کنید:")?.trim() || null;
      if (!receiptReference) return;
      note = window.prompt("یادداشت تطبیق رسید (اختیاری):")?.trim() || null;
    } else {
      const actionLabel = status === "waived" ? "معافیت" : "ابطال";
      if (!window.confirm(`صورتحساب حذف نمی‌شود؛ فقط با ممیزی ${actionLabel} می‌شود. ادامه می‌دهید؟`)) return;
      note = window.prompt(`دلیل ${actionLabel} (الزامی):`)?.trim() || null;
      if (!note || note.length < 2) return;
    }
    setBusy(true); setMessage("");
    try {
      await apiFetch("PATCH", { action: "invoice_status", id: item.id, status, receipt_reference: receiptReference, note });
      await load();
      setMessage(status === "paid" ? "وضعیت با شناسهٔ رسید ثبت شد؛ پرداخت آنلاین انجام نشده است." : "صورتحساب تعیین‌تکلیف شد و سابقهٔ آن حفظ شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعیین وضعیت صورتحساب ناموفق بود.");
    } finally { setBusy(false); }
  }

  const memberName = (id: string) => members.find((item) => item.id === id)?.full_name ?? "پروندهٔ عضو پیوندشده";
  const tariffName = (id: string) => tariffs.find((item) => item.id === id)?.name ?? "تعرفهٔ ثبت‌شده";
  const existingSuggestionIds = new Set(tariffs.map((item) => item.config_suggestion_id).filter(Boolean));
  const unusedSuggestions = suggestions.filter((item) => !existingSuggestionIds.has(item.id));
  const activeTariffs = tariffs.filter((item) => item.status === "active");

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی مدیریت شهریه…</div></main>;

  return (
    <main className="inquiry-admin" dir="rtl">
      <header className="inquiry-admin-header">
        <div>
          <Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link>
          <h1>مدیریت شهریه و صورتحساب</h1>
          <p>تعرفه‌های پیشنهادی فقط با اقدام صریح مدیر به‌صورت پیش‌نویس ثبت می‌شوند. درگاه پرداخت آنلاین در این ماژول وجود ندارد.</p>
        </div>
        <div className="public-portal-admin-actions">
          <Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link>
          <Link className="button button-quiet" href="/">مشاهده درگاه عمومی</Link>
        </div>
      </header>

      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setMessage(""); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id} — {item.role}</option>)}</select></label>}
      {selected && <div className="organization-strip"><span>سازمان فعال</span><strong>{selected.sports_tenants?.name ?? "سازمان انتخاب‌شده"}</strong><span className="role-chip">نقش: {selected.role}</span></div>}
      {!selected && memberships.length > 0 && <div className="notice">برای ادامه، سازمانی را انتخاب کنید که در آن مالک یا مدیر هستید.</div>}

      {selected && <>
        <section className="inquiry-list">
          <div className="section-heading"><div><span className="eyebrow">LOCAL RATE SUGGESTIONS</span><h2>نرخ‌های اولیه برای پیش‌نویس</h2></div><span className="status-chip">قابل ویرایش · هنوز غیرفعال</span></div>
          <p className="module-note">این مقادیر از فایل تنظیمات محلی می‌آیند؛ صرفاً با فشردن دکمه ثبت می‌شوند، به تعرفهٔ پیش‌نویس همین سازمان تبدیل می‌گردند و خودکار فعال یا برای عضوی صادر نمی‌شوند. دورهٔ زمانی خالی می‌ماند.</p>
          {unusedSuggestions.length ? <div className="record-list">{unusedSuggestions.map((item) => <article className="record-row" key={item.id}><div><strong>{item.name}</strong><small>{amountLabel(item.amount, item.currency)} · {item.cadence_label ?? "بدون دورهٔ زمانی"}</small></div><button className="button button-quiet" disabled={busy} onClick={() => void addSuggestion(item)}>ثبت به‌صورت پیش‌نویس</button></article>)}</div> : <p className="empty-cell">همهٔ پیشنهادهای فعلی برای این سازمان پیش‌نویس شده‌اند؛ برای اصلاح مبلغ از فهرست تعرفه‌ها استفاده کنید.</p>}
        </section>

        <section className="inquiry-list">
          <div className="section-heading"><div><span className="eyebrow">TARIFF MANAGEMENT</span><h2>تعرفه‌ها</h2></div><span className="status-chip">{tariffs.length.toLocaleString("fa-IR")} تعرفه</span></div>
          <form className="form-grid" onSubmit={submitNewTariff}>
            <label className="field"><span>نام تعرفهٔ جدید</span><input required minLength={2} maxLength={160} value={newTariff.name} onChange={(event) => setNewTariff({ ...newTariff, name: event.target.value })} /></label>
            <label className="field"><span>مبلغ (اختیاری تا زمان پیکربندی)</span><input type="number" min="0.0001" step="0.0001" value={newTariff.amount} onChange={(event) => setNewTariff({ ...newTariff, amount: event.target.value })} /></label>
            <label className="field"><span>واحد پول</span><input maxLength={12} value={newTariff.currency} onChange={(event) => setNewTariff({ ...newTariff, currency: event.target.value })} /></label>
            <label className="field"><span>دورهٔ زمانی (در صورت اعلام رسمی)</span><input maxLength={80} placeholder="خالی بگذارید اگر تعیین نشده" value={newTariff.cadence_label} onChange={(event) => setNewTariff({ ...newTariff, cadence_label: event.target.value })} /></label>
            <label className="field field-wide"><span>توضیح</span><textarea rows={2} maxLength={1200} value={newTariff.description} onChange={(event) => setNewTariff({ ...newTariff, description: event.target.value })} /></label>
            <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت تعرفه به‌صورت پیش‌نویس</button></div>
          </form>
          <div className="record-list">
            {tariffs.length ? tariffs.map((item) => <article className="record-row" key={item.id}>
              {editingId === item.id ? <form className="form-grid field-wide" onSubmit={saveTariff}>
                <label className="field"><span>نام</span><input required minLength={2} maxLength={160} value={editingTariff.name} onChange={(event) => setEditingTariff({ ...editingTariff, name: event.target.value })} /></label>
                <label className="field"><span>مبلغ</span><input type="number" min="0.0001" step="0.0001" value={editingTariff.amount} onChange={(event) => setEditingTariff({ ...editingTariff, amount: event.target.value })} /></label>
                <label className="field"><span>واحد پول</span><input maxLength={12} value={editingTariff.currency} onChange={(event) => setEditingTariff({ ...editingTariff, currency: event.target.value })} /></label>
                <label className="field"><span>دورهٔ زمانی (اختیاری)</span><input maxLength={80} value={editingTariff.cadence_label} onChange={(event) => setEditingTariff({ ...editingTariff, cadence_label: event.target.value })} /></label>
                <label className="field field-wide"><span>توضیح</span><textarea rows={2} maxLength={1200} value={editingTariff.description} onChange={(event) => setEditingTariff({ ...editingTariff, description: event.target.value })} /></label>
                <label className="field"><span>وضعیت</span><select value={editingTariff.status} onChange={(event) => setEditingTariff({ ...editingTariff, status: event.target.value as TariffStatus })}><option value="draft">پیش‌نویس</option><option value="active">فعال (فقط پس از تأیید مدیر)</option><option value="archived">بایگانی</option></select></label>
                <div className="form-actions"><button className="button button-primary" disabled={busy}>ذخیره ویرایش</button><button type="button" className="button button-quiet" onClick={() => setEditingId("")}>انصراف</button></div>
              </form> : <>
                <div><strong>{item.name} <span className="status-chip">{tariffStatusLabel[item.status]}</span></strong><small>{amountLabel(item.amount, item.currency)} · {item.cadence_label || "بدون دورهٔ زمانی"}{item.description ? ` · ${item.description}` : ""}</small></div>
                <div className="record-actions"><button className="button button-quiet" disabled={busy} onClick={() => startEdit(item)}>ویرایش</button>{item.status !== "archived" && <button className="button button-quiet" disabled={busy} onClick={() => startEdit({ ...item, status: "archived" })}>بایگانی</button>}</div>
              </>}
            </article>) : <p className="empty-cell">هنوز تعرفه‌ای به سازمان افزوده نشده است.</p>}
          </div>
          <p className="module-note">فعال‌سازی تعرفه مستلزم مبلغ و واحد پول است. تعرفهٔ بایگانی‌شده حذف فیزیکی نمی‌شود؛ صورتحساب‌های قبلی نیز مبلغ و واحد پول زمان صدور را حفظ می‌کنند.</p>
        </section>

        <section className="inquiry-list">
          <div className="section-heading"><div><span className="eyebrow">MANUAL INVOICE ISSUE</span><h2>صدور صورتحساب</h2></div><span className="status-chip">نیازمند اقدام صریح مدیر</span></div>
          <p className="module-note">دورهٔ صورتحساب از مدیر گرفته می‌شود و هیچ بازه‌ای حدس زده نمی‌شود. صدور فقط برای عضو فعال همین سازمان و تعرفهٔ فعال انجام می‌شود.</p>
          <form className="form-grid" onSubmit={issueInvoice}>
            <label className="field"><span>عضو واجد شرایط صدور صورتحساب</span><select required value={invoiceMember} onChange={(event) => setInvoiceMember(event.target.value)}><option value="">انتخاب عضو</option>{members.map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.membership_number ? ` — ${item.membership_number}` : ""}{item.status !== "active" ? " · پرونده غیرفعال، هویت تأییدشده" : ""}</option>)}</select></label>
            <label className="field"><span>تعرفهٔ فعال</span><select required value={invoiceTariff} onChange={(event) => setInvoiceTariff(event.target.value)}><option value="">انتخاب تعرفه</option>{activeTariffs.map((item) => <option key={item.id} value={item.id}>{item.name} — {amountLabel(item.amount, item.currency)}</option>)}</select></label>
            <label className="field"><span>دورهٔ صورتحساب (ورودی مدیر)</span><input required minLength={1} maxLength={80} value={periodLabel} onChange={(event) => setPeriodLabel(event.target.value)} placeholder="برچسب دقیق دوره را وارد کنید" /></label>
            <label className="field"><span>تاریخ سررسید (اختیاری)</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
            <div className="form-actions"><button className="button button-primary" disabled={busy || !activeTariffs.length || !members.length}>صدور صورتحساب برای عضو انتخاب‌شده</button></div>
          </form>
          {activeTariffs.length === 0 && <p className="empty-cell">برای صدور، ابتدا یک تعرفهٔ پیکربندی‌شده را صریحاً فعال کنید.</p>}
          {members.length === 0 && <p className="empty-cell">عضو فعالی یا پرونده غیرفعالِ دارای هویت تأییدشده برای صدور صورتحساب وجود ندارد.</p>}
        </section>

        <section className="inquiry-list">
          <div className="section-heading"><div><span className="eyebrow">AUDITABLE INVOICES</span><h2>صورتحساب‌ها</h2></div><span className="status-chip">{invoices.length.toLocaleString("fa-IR")} رکورد</span></div>
          <div className="record-list">{invoices.length ? invoices.map((item) => <article className="record-row" key={item.id}>
            <div><strong>{memberName(item.member_id)} — {tariffName(item.tariff_id)}</strong><small>{item.period_label} · {amountLabel(item.amount, item.currency)} · وضعیت: {invoiceStatusLabel[item.status]} · سررسید: {dateLabel(item.due_date)}</small>
              {item.purpose && <small>نوع پرداخت: {purposeLabel(item.purpose)}</small>}
              {item.receipt_reference && <small>شناسه رسید تطبیق‌شده: {item.receipt_reference}</small>}
              {item.receipt_storage_path && <small>فایل رسید متقاضی: {item.receipt_original_file_name || "رسید بارگذاری‌شده"} · {item.receipt_uploaded_at ? new Date(item.receipt_uploaded_at).toLocaleDateString("fa-IR") : ""}</small>}
              {item.receipt_signed_url && <a href={item.receipt_signed_url} target="_blank" rel="noreferrer">مشاهده امن رسید متقاضی</a>}
              {item.resolution_note && <small>یادداشت تعیین‌تکلیف: {item.resolution_note}</small>}
            </div>
            {item.status === "issued" && <div className="record-actions"><button className="button button-quiet" disabled={busy} onClick={() => void resolveInvoice(item, "paid")}>ثبت پرداخت دستی پس از تطبیق رسید</button><button className="button button-quiet" disabled={busy} onClick={() => void resolveInvoice(item, "waived")}>ثبت معافیت</button><button className="button button-quiet" disabled={busy} onClick={() => void resolveInvoice(item, "void")}>ابطال با دلیل</button></div>}
          </article>) : <p className="empty-cell">صورتحسابی صادر نشده است.</p>}</div>
          <p className="module-note">ثبت پرداخت فقط رویداد دستی پس از تطبیق رسید است؛ این صفحه به درگاه وصل نیست و هیچ وجهی دریافت نمی‌کند. سوابق صورتحساب حذف نمی‌شوند.</p>
        </section>
      </>}
      {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
    </main>
  );
}
