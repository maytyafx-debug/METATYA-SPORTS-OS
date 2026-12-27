"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { id: string; name: string; status: string } | null };
type Member = { id: string; full_name: string; status: string };
type ConsentRequest = {
  id: string; member_id: string; requested_scopes: string[]; status: string;
  delivery_status: string; created_at: string; cancelled_at: string | null;
  cancellation_reason: string | null;
};
type Payload = { error?: string; requests?: ConsentRequest[]; members?: Member[]; delivery?: { configured: boolean; status: string }; request_id?: string; message?: string };

const scopeLabels: Record<string, string> = {
  public_name: "نمایش نام عمومی",
  photo: "انتشار تصویر",
  honors: "نمایش افتخارات",
};

export default function GuardianConsentPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [requests, setRequests] = useState<ConsentRequest[]>([]);
  const [memberId, setMemberId] = useState("");
  const [scopes, setScopes] = useState<string[]>(["public_name"]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [deliveryConfigured, setDeliveryConfigured] = useState(false);

  const selected = useMemo(() => memberships.find((item) => item.tenant_id === tenantId), [memberships, tenantId]);
  const isManager = selected?.role === "owner" || selected?.role === "admin";

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/guardian-consent", {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (!response.ok) throw new Error(payload.error || "دریافت اطلاعات ناموفق بود.");
    setMembers(payload.members ?? []);
    setRequests(payload.requests ?? []);
    setDeliveryConfigured(payload.delivery?.configured === true);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        if (!rows.length) { setMessage("حساب شما به سازمان فعالی متصل نیست."); return; }
        let preferred = "";
        try { preferred = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id) ?? ""; } catch {}
        const initial = rows.find((row) => row.tenant_id === preferred) ?? (rows.length === 1 ? rows[0] : null);
        if (initial) setTenantId(initial.tenant_id);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    void load(tenantId).catch((error) => setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."));
  }, [tenantId, load]);

  function toggleScope(scope: string) {
    setScopes((current) => current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope]);
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!memberId || scopes.length === 0 || !tenantId) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/guardian-consent", {
        method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ member_id: memberId, scopes }),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "ثبت درخواست ناموفق بود.");
      setMessage(payload.message || "درخواست ثبت شد.");
      setMemberId("");
      await load(tenantId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت درخواست ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function cancelRequest(requestId: string) {
    if (!tenantId || busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/guardian-consent", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ action: "cancel", request_id: requestId }),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "لغو درخواست ناموفق بود.");
      setMessage("درخواست لغو شد؛ هیچ رضایت تأییدشده‌ای ایجاد نشده بود.");
      await load(tenantId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "لغو درخواست ناموفق بود.");
    } finally { setBusy(false); }
  }

  const memberName = (id: string) => members.find((item) => item.id === id)?.full_name ?? "پرونده عضو";
  const dateLabel = (value: string) => new Date(value).toLocaleString("fa-IR");

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="page-header">
          <div><span className="eyebrow">PRIVACY & GUARDIAN CONSENT</span><h1>گردش رضایت سرپرست</h1>
            <p>ثبت درخواست محدود و مستند برای انتشار اطلاعات عمومی افراد زیر ۱۸ سال یا با سن نامشخص.</p></div>
          <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
        </header>

        {memberships.length > 1 && <section className="content-panel">
          <label className="field"><span>سازمان فعال</span>
            <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
              <option value="">انتخاب سازمان</option>
              {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
            </select>
          </label>
        </section>}

        {!isManager && tenantId && <div className="notice" role="status">این نسخه فقط برای مدیر یا مالک سازمان قابل استفاده است. مسئول اجرایی/دبیر تا زمان تعریف حساب کاربری و مجوز محدود، دسترسی اجرایی ندارد.</div>}

        {isManager && <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">NEW REQUEST</span><h2>ایجاد درخواست رضایت</h2></div></div>
            <p className="module-note">درخواست فقط ثبت می‌شود. در حال حاضر سرویس ارسال و احراز هویت سرپرست متصل نیست؛ بنابراین هیچ لینک تأیید صادر یا هیچ رضایتی ثبت نمی‌شود.</p>
            <form className="form-grid" onSubmit={createRequest}>
              <label className="field field-wide"><span>پرونده مرجع عضو</span>
                <select required value={memberId} onChange={(event) => setMemberId(event.target.value)}>
                  <option value="">انتخاب عضو زیر ۱۸ سال یا با سن نامشخص</option>
                  {members.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}
                </select>
              </label>
              <fieldset className="field field-wide"><legend>دامنه دقیق رضایت درخواستی</legend>
                {Object.entries(scopeLabels).map(([scope, label]) => <label key={scope} className="checkbox-field">
                  <input type="checkbox" checked={scopes.includes(scope)} onChange={() => toggleScope(scope)} /> {label}
                </label>)}
              </fieldset>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !memberId || scopes.length === 0}>ثبت درخواست در انتظار ارسال</button></div>
            </form>
          </section>

          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">AUDITABLE REQUESTS</span><h2>سوابق درخواست‌ها</h2></div></div>
            <div className="notice" role="status">
              وضعیت اتصال ارسال: {deliveryConfigured ? "متصل" : "تنظیم‌نشده"} — وضعیت تأیید سرپرست در این نسخه همیشه تأییدنشده باقی می‌ماند.
            </div>
            <div className="record-list">
              {requests.length ? requests.map((item) => <article className="record-row" key={item.id}>
                <div><strong>{memberName(item.member_id)}</strong>
                  <small>{item.requested_scopes.map((scope) => scopeLabels[scope] ?? scope).join("، ")}</small>
                  <small>ثبت: {dateLabel(item.created_at)} · {item.status === "cancelled" ? "لغوشده" : "در انتظار ارسال"}</small>
                  <small>ارسال: {item.delivery_status === "provider_unconfigured" ? "سرویس ارسال متصل نیست" : item.delivery_status}</small>
                  {item.cancellation_reason && <small>علت لغو: {item.cancellation_reason}</small>}
                </div>
                {item.status === "pending_delivery" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void cancelRequest(item.id)}>لغو درخواست</button>}
              </article>) : <p className="empty-cell">درخواستی ثبت نشده است.</p>}
            </div>
          </section>
        </>}

        {message && <div className="notice" role="status" aria-live="polite">{message}</div>}
        <footer className="page-footer"><span>METATYA SPORTS MANAGEMENT OS</span><span>حریم خصوصی و رضایت آگاهانه</span></footer>
      </div>
    </main>
  );
}
