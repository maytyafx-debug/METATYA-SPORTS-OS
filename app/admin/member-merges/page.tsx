"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type MergeAudit = { id: string; source_name: string; canonical_name: string; reason: string; created_at: string };
type Candidate = {
  member_id: string;
  full_name: string;
  sport_type: string | null;
  membership_number: string | null;
  status: string;
  match_reason: "national_id_match" | "similar_name";
};

export default function MemberMergesPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [fullName, setFullName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [history, setHistory] = useState<MergeAudit[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [canonicalId, setCanonicalId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const identityMatchCandidates = useMemo(() => candidates.filter((item) => item.match_reason === "national_id_match"), [candidates]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((row) => row.role === "owner" || row.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای این بخش، عضویت فعال مدیر یا مالک سازمان لازم است.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) { setHistory([]); return; }
    let active = true;
    void fetch("/api/sports/member-merges", { headers: { "x-tenant-id": tenantId }, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "دریافت سابقه ادغام ناموفق بود.");
        if (active) setHistory(payload.merges ?? []);
      })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت سابقه ادغام ناموفق بود."); });
    return () => { active = false; };
  }, [tenantId]);

  async function request(body: Record<string, unknown>) {
    const response = await fetch("/api/sports/member-merges", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "درخواست انجام نشد.");
    return payload;
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage(""); setCandidates([]); setSourceId(""); setCanonicalId("");
    try {
      const result = await request({ action: "candidates", full_name: fullName, national_id: nationalId });
      setCandidates(result.candidates ?? []);
      setMessage((result.candidates ?? []).length ? "پرونده‌های مشابه پیدا شدند. ادغام فقط میان دو پرونده با شناسه ملی معتبر و مدرک تأییدشده امکان‌پذیر است." : "پرونده مشابهی با این مشخصات پیدا نشد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "جست‌وجو ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function merge() {
    if (!sourceId || !canonicalId || sourceId === canonicalId) {
      setMessage("پرونده مبدأ و پرونده مرجع را جداگانه انتخاب کنید.");
      return;
    }
    if (!window.confirm("ارتباطات عملیاتی پرونده مبدأ به پرونده مرجع منتقل می‌شوند. پرونده مبدأ و سابقه ادغام حذف نخواهند شد. ادامه می‌دهید؟")) return;
    setBusy(true); setMessage("");
    try {
      await request({ action: "merge", source_member_id: sourceId, canonical_member_id: canonicalId, reason });
      setMessage("ادغام با موفقیت ثبت شد؛ پرونده مبدأ و سابقه حسابرسی حفظ شده‌اند. برای مشاهده وضعیت به‌روز، جست‌وجو را دوباره اجرا کنید.");
      setCandidates([]); setSourceId(""); setCanonicalId(""); setReason("");
      const historyResponse = await fetch("/api/sports/member-merges", { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
      const historyPayload = await historyResponse.json();
      if (historyResponse.ok) setHistory(historyPayload.merges ?? []);
    } catch (error) { setMessage(error instanceof Error ? error.message : "ادغام انجام نشد."); }
    finally { setBusy(false); }
  }

  return (
    <main className="admin-inquiries specialists-page" dir="rtl">
      <header className="admin-inquiries-header">
        <div>
          <span className="public-eyebrow">SHARED PERSON REGISTRY</span>
          <h1>تطبیق و یکپارچه‌سازی پرونده‌های اشخاص</h1>
          <p>یک پرونده مرجع برای هر شخص؛ نقش‌ها و سوابق سازمانی به همان شناسه متصل می‌مانند.</p>
        </div>
        <div className="public-portal-admin-actions"><Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link></div>
      </header>

      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setCandidates([]); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}

      <section className="admin-inquiry-section">
        <h2>۱. یافتن پرونده‌های مشابه</h2>
        <p>نام مشابه فقط هشدار ایجاد می‌کند. برای ادغام، شناسه ملی باید از نظر رقم کنترل معتبر باشد و مدرک ملی هر دو پرونده قبلاً تأیید شده باشد.</p>
        <form className="form-grid" onSubmit={search}>
          <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
          <label className="field"><span>کد ملی (فقط برای تطبیق امن)</span><input inputMode="numeric" autoComplete="off" maxLength={10} value={nationalId} onChange={(event) => setNationalId(event.target.value)} placeholder="۱۰ رقم" /><small>کد ملی در فهرست نتایج نمایش داده نمی‌شود.</small></label>
          <div className="form-actions"><button className="button button-primary" disabled={busy || !tenantId}>{busy ? "در حال بررسی…" : "جست‌وجوی پرونده‌های مشابه"}</button></div>
        </form>
      </section>

      {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}

      {candidates.length > 0 && <section className="admin-inquiry-section">
        <h2>۲. نتایج تطبیق</h2>
        <div className="table-wrap"><table><thead><tr><th>نام پرونده</th><th>شناسه عضویت</th><th>رشته</th><th>وضعیت تطبیق</th><th>وضعیت پرونده</th></tr></thead><tbody>
          {candidates.map((item) => <tr key={item.member_id}><td>{item.full_name}</td><td>{item.membership_number ?? "—"}</td><td>{item.sport_type ?? "—"}</td><td>{item.match_reason === "national_id_match" ? "شناسه ملی یکسان" : "نام مشابه؛ نیازمند بررسی"}</td><td>{item.status}</td></tr>)}
        </tbody></table></div>
      </section>}

      {identityMatchCandidates.length >= 2 && <section className="admin-inquiry-section">
        <h2>۳. ادغام کنترل‌شده</h2>
        <p>پرونده مرجع، پرونده‌ای است که باید پس از ادغام باقی بماند. پرونده مبدأ بایگانی ارجاعی می‌شود و سابقه آن حذف نخواهد شد.</p>
        <div className="form-grid">
          <label className="field"><span>پرونده مبدأ</span><select value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">انتخاب پرونده مبدأ</option>{identityMatchCandidates.map((item) => <option key={item.member_id} value={item.member_id}>{item.full_name} · {item.membership_number ?? item.member_id.slice(0, 8)}</option>)}</select></label>
          <label className="field"><span>پرونده مرجع</span><select value={canonicalId} onChange={(event) => setCanonicalId(event.target.value)}><option value="">انتخاب پرونده مرجع</option>{identityMatchCandidates.map((item) => <option key={item.member_id} value={item.member_id}>{item.full_name} · {item.membership_number ?? item.member_id.slice(0, 8)}</option>)}</select></label>
          <label className="field field-wide"><span>دلیل مستند ادغام</span><textarea required minLength={8} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="مثلاً تطبیق دو پرونده بر اساس شناسه ملی و مدارک هویتی تأییدشده" /></label>
          <div className="form-actions"><button type="button" className="button button-primary" disabled={busy || !tenantId || !sourceId || !canonicalId || sourceId === canonicalId || reason.trim().length < 8} onClick={() => void merge()}>{busy ? "در حال ثبت…" : "انتقال ارتباطات و ثبت سابقه ادغام"}</button></div>
        </div>
      </section>}

      <section className="admin-inquiry-section">
        <h2>قواعد حفظ داده</h2>
        <ul>
          <li>هیچ پرونده‌ای به دلیل تشابه نام به‌صورت خودکار ادغام نمی‌شود.</li>
          <li>شناسه ملی در نتایج یا گزارش عمومی نمایش داده نمی‌شود.</li>
          <li>اگر هر دو پرونده در یک نقش تخصصی سابقه داشته باشند، عملیات متوقف می‌شود تا تعارض آن نقش دستی بررسی شود.</li>
          <li>پرونده مبدأ، مدارک و سوابق حسابرسی آن حفظ می‌شوند؛ ارتباطات عملیاتی به پرونده مرجع منتقل می‌شوند.</li>
        </ul>
      <section className="admin-inquiry-section">
        <h2>سوابق ادغام ثبت‌شده</h2>
        <p>این گزارش برای ردگیری عملیات نگهداری می‌شود؛ رکورد مبدأ و مدارک تاریخی آن حذف نمی‌شوند.</p>
        <div className="table-wrap"><table><thead><tr><th>پرونده مبدأ</th><th>پرونده مرجع</th><th>دلیل ثبت‌شده</th><th>تاریخ</th></tr></thead><tbody>
          {history.length ? history.map((item) => <tr key={item.id}><td>{item.source_name}</td><td>{item.canonical_name}</td><td>{item.reason}</td><td>{new Date(item.created_at).toLocaleString("fa-IR")}</td></tr>) : <tr><td colSpan={4} className="empty-cell">هنوز سابقه ادغامی ثبت نشده است.</td></tr>}
        </tbody></table></div>
      </section>
      </section>
    </main>
  );
}
