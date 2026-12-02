"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; membership_number: string | null; category: string | null; status: string };
type Renewal = { id: string; status: string; note: string | null; created_at: string; reviewed_at: string | null };
type CompetitionResult = { id: string; competitionName: string; competitionDate: string; score: number | null; rank: number | null };
type DuesInvoice = { id: string; period_label: string; amount: number | string; currency: string; due_date: string | null; status: "issued" | "paid" | "waived" | "void"; issued_at: string; paid_at: string | null; receipt_reference: string | null };
type Payload = { error?: string; message?: string; linked?: boolean; member?: Member; renewalRequests?: Renewal[]; competitionResults?: CompetitionResult[]; duesInvoices?: DuesInvoice[]; request?: Renewal };

const statusLabel: Record<string, string> = {
  active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده",
  pending: "در انتظار بررسی", under_review: "در حال بررسی",
  approved: "تأییدشده", rejected: "ردشده", closed: "بسته‌شده",
  issued: "صادرشده / پرداخت‌نشده", paid: "پرداخت ثبت‌شده", waived: "معاف‌شده", void: "باطل‌شده",
};

export default function AthleteAccountPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [requests, setRequests] = useState<Renewal[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [duesInvoices, setDuesInvoices] = useState<DuesInvoice[]>([]);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [linked, setLinked] = useState(false);

  const apiFetch = useCallback(async (method = "GET", body?: unknown): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": tenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch("/api/sports/member-self-service", {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (response.status === 401) {
      window.location.assign("/login?next=/portal/athlete");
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
    setDuesInvoices(payload.duesInvoices ?? []);
    if (!payload.linked && payload.message) setMessage(payload.message);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/login?next=/portal/athlete");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("role", "member").eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (active) {
          setMemberships(rows);
          if (rows.length === 1) setTenantId(rows[0].tenant_id);
          if (!rows.length) setMessage("حساب شما هنوز به‌عنوان عضو ورزشکار در سازمانی ثبت نشده است.");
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

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;

  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/portal" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>ATHLETE SELF-SERVICE</small></span></Link>
        <Link href="/portal" className="public-admin-link">بازگشت به درگاه عمومی</Link>
      </header>
      <section className="public-section">
        <div className="public-section-heading"><span className="public-eyebrow">ATHLETE ACCOUNT</span><h1>پنل خدمات ورزشکار</h1><p>مشاهده اطلاعات پایه پرونده و پیگیری درخواست تمدید عضویت.</p></div>
        {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setMessage(""); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
        {tenantId && linked && member && <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">MEMBER PROFILE</span><h2>خلاصه پرونده</h2></div><span className="status-chip">{statusLabel[member.status] ?? member.status}</span></div>
            <div className="public-service-grid">
              <article className="public-service-card"><span>نام</span><h3>{member.full_name}</h3></article>
              <article className="public-service-card"><span>حوزه فعالیت</span><h3>{member.sport_type || "ثبت نشده"}</h3></article>
              <article className="public-service-card"><span>شماره عضویت</span><h3>{member.membership_number || "ثبت نشده"}</h3></article>
              <article className="public-service-card"><span>رده</span><h3>{member.category || "ثبت نشده"}</h3></article>
            </div>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">COMPETITION HISTORY</span><h2>سوابق مسابقات و نتایج</h2></div><span className="status-chip">{competitionResults.length} نتیجه</span></div>
            {competitionResults.length ? <div className="table-wrap"><table><thead><tr><th>نام مسابقه</th><th>امتیاز</th><th>رتبه</th><th>تاریخ</th></tr></thead><tbody>{competitionResults.map((item) => <tr key={item.id}><td>{item.competitionName}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td><td>{new Date(item.competitionDate).toLocaleDateString("fa-IR")}</td></tr>)}</tbody></table></div> : <p className="empty-cell">هنوز نتیجه‌ای برای پرونده شما ثبت نشده است.</p>}
            <p className="module-note">این فهرست فقط از نتایجی ساخته می‌شود که به پرونده متصل به حساب شما تعلق دارند.</p>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">DUES & RECEIPTS</span><h2>وضعیت صورتحساب و رسید</h2></div><span className="status-chip">فقط مشاهده</span></div>
            <p className="module-note">این بخش فقط صورتحساب‌های پروندهٔ پیوندشده را نشان می‌دهد و امکان پرداخت یا ارسال وجه ندارد.</p>
            <div className="record-list">{duesInvoices.length ? duesInvoices.map((item) => <article className="record-row" key={item.id}><div><strong>{item.period_label}</strong><small>{Number(item.amount).toLocaleString("fa-IR", { maximumFractionDigits: 4 })} {item.currency} · {statusLabel[item.status] ?? item.status} · سررسید: {item.due_date ? new Date(`${item.due_date}T00:00:00`).toLocaleDateString("fa-IR") : "تعیین نشده"}</small>{item.receipt_reference && <small>شناسه رسید ثبت‌شده: {item.receipt_reference}</small>}</div><time>{new Date(item.issued_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">صورتحسابی برای پروندهٔ پیوندشده ثبت نشده است.</p>}</div>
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
            <div className="record-list">{requests.length ? requests.map((item) => <article className="record-row" key={item.id}><div><strong>{statusLabel[item.status] ?? item.status}</strong><small>{item.note || "بدون توضیحات"}</small></div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">درخواستی ثبت نشده است.</p>}</div>
          </section>
        </>}
        {tenantId && !linked && <div className="notice">پرونده ورزشکاری هنوز به حساب شما متصل نشده است. برای اتصال، با مدیر سازمان تماس بگیرید.</div>}
        {message && <p className="public-form-message" role="status">{message}</p>}
      </section>
    </main>
  );
}
