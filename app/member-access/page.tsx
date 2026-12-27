"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants?: { id: string; name: string; status: string } | null;
};
type Member = { id: string; full_name: string; sport_type: string | null; status: string };
type Candidate = { user_id: string; role: string };
type AccountLink = { member_id: string; user_id: string; created_at: string };
type Payload = {
  error?: string;
  members?: Member[];
  candidates?: Candidate[];
  links?: AccountLink[];
  link?: { id: string; member_id: string; created_at: string };
};

export default function MemberAccessPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [links, setLinks] = useState<AccountLink[]>([]);
  const [memberId, setMemberId] = useState("");
  const [userId, setUserId] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [provisioningKey, setProvisioningKey] = useState("");
  const [pendingOperationId, setPendingOperationId] = useState("");
  const [pendingOperationState, setPendingOperationState] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const apiFetch = useCallback(async (method = "GET", body?: unknown): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": tenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch("/api/sports/member-accounts", {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId]);

  const load = useCallback(async () => {
    const payload = await apiFetch();
    setMembers(payload.members ?? []);
    setCandidates(payload.candidates ?? []);
    setLinks(payload.links ?? []);
    const requestedMemberId = new URLSearchParams(window.location.search).get("member_id");
    if (requestedMemberId && (payload.members ?? []).some((member) => member.id === requestedMemberId)) {
      setMemberId(requestedMemberId);
    }
    const operationsResponse = await fetch("/api/sports/member-accounts/provision", {
      headers: { "x-tenant-id": tenantId }, cache: "no-store",
    });
    if (operationsResponse.ok) {
      const operationsPayload = await operationsResponse.json() as { operations?: Array<{ id: string; state: string }> };
      const pending = operationsPayload.operations?.[0];
      if (pending?.id) {
        setPendingOperationId(pending.id);
        setPendingOperationState(pending.state);
      }
    }
  }, [apiFetch, tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/login");
          return;
        }
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        const managers = rows.filter((item) => item.role === "owner" || item.role === "admin");
        if (active) {
          setMemberships(managers);
          if (managers.length === 1) setTenantId(managers[0].tenant_id);
          if (!managers.length) setMessage("حساب شما دسترسی مدیریت اتصال پرونده‌ها را ندارد.");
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

  async function provisionAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const requestKey = provisioningKey || crypto.randomUUID();
      if (!provisioningKey) setProvisioningKey(requestKey);
      const response = await fetch("/api/sports/member-accounts/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ member_id: memberId, email: newEmail, idempotency_key: requestKey }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; user_id?: string; message?: string; state?: string; operation_id?: string };
      if (payload.operation_id && payload.state !== "completed") {
        setPendingOperationId(payload.operation_id);
        setPendingOperationState(payload.state ?? "needs_review");
      }
      if (!response.ok) throw new Error(payload.error || "ارسال دعوت‌نامه انجام نشد.");
      setMessage(payload.message || "وضعیت عملیات ثبت شد.");
      if (payload.state === "completed") {
        setNewEmail("");
        setMemberId("");
        setProvisioningKey("");
        setPendingOperationId("");
        setPendingOperationState("");
        await load();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارسال دعوت‌نامه ورزشکار ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function recoverProvisioning() {
    if (!pendingOperationId || !tenantId) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/member-accounts/provision/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ operation_id: pendingOperationId }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; message?: string; state?: string };
      if (payload.state) setPendingOperationState(payload.state);
      if (!response.ok) throw new Error(payload.error || "بازیابی عملیات انجام نشد.");
      setMessage(payload.message || "وضعیت عملیات به‌روزرسانی شد.");
      if (payload.state === "completed") {
        setPendingOperationId("");
        setPendingOperationState("");
        setProvisioningKey("");
        setNewEmail("");
        setMemberId("");
        await load();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بازیابی عملیات ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await apiFetch("POST", { member_id: memberId, user_id: userId });
      setMemberId("");
      setUserId("");
      await load();
      setMessage("اتصال پرونده به حساب با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "اتصال پرونده انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  const linkedMembers = new Set(links.map((item) => item.member_id));
  const linkedUsers = new Set(links.map((item) => item.user_id));
  const availableMembers = members.filter((item) => !linkedMembers.has(item.id));
  const availableCandidates = candidates.filter((item) => !linkedUsers.has(item.user_id));

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال آماده‌سازی…</div></main>;

  return (
    <main className="content-area" dir="rtl">
      <header className="topbar">
        <div><span className="topbar-kicker">ATHLETE ACCOUNT ACCESS</span><h1>اتصال حساب ورزشکاران</h1></div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      {memberships.length > 1 && (
        <label className="tenant-picker">
          <span>سازمان فعال</span>
          <select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setMessage(""); }}>
            <option value="">انتخاب سازمان</option>
            {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
          </select>
        </label>
      )}
      {tenantId && (
        <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ATHLETE ACCOUNT INVITATION</span><h3>ارسال دعوت‌نامه حساب ورزشکار</h3></div><span className="status-chip">فقط مالک یا مدیر</span></div>
            <p className="module-note">پرونده را به ایمیل خود ورزشکار یا سرپرست مجاز متصل کنید. دعوت‌نامه برای تعیین رمز شخصی ارسال می‌شود؛ پس از تأیید ایمیل، ورزشکار می‌تواند وارد پنل شود و مدارک هویتی را بارگذاری کند. وضعیت عضویت ورزشی تا بررسی و تأیید مدیر غیرفعال باقی می‌ماند. درخواست‌های تکراری با شناسه یکتا مهار می‌شوند؛ اگر عملیات نیازمند بررسی شود، همان درخواست را با شناسه تازه ارسال نکنید.</p>
            <form className="form-grid" onSubmit={provisionAccount}>
              <label className="field"><span>پرونده ورزشکار</span><select required value={memberId} onChange={(event) => { setMemberId(event.target.value); setProvisioningKey(""); }}><option value="">انتخاب پرونده</option>{availableMembers.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.sport_type || "حوزه عمومی"}</option>)}</select></label>
              <label className="field"><span>ایمیل ورزشکار یا سرپرست مجاز</span><input type="email" required autoComplete="email" maxLength={254} value={newEmail} onChange={(event) => { setNewEmail(event.target.value); setProvisioningKey(""); }} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !memberId || !newEmail.trim()}>{busy ? "در حال ارسال دعوت‌نامه…" : "ارسال دعوت‌نامه و اتصال پرونده"}</button></div>
            </form>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">CONTROLLED LINKING</span><h3>اتصال پرونده به حساب کاربری</h3></div><span className="status-chip">فقط مدیر سازمان</span></div>
            <p className="module-note">هر پرونده فقط به یک حساب عضو فعال در همان سازمان متصل می‌شود. شناسه حساب مقصد را پیش از ثبت با فرد مربوط تطبیق دهید.</p>
            <form className="form-grid" onSubmit={submit}>
              <label className="field"><span>پرونده عضو</span><select required value={memberId} onChange={(event) => setMemberId(event.target.value)}><option value="">انتخاب پرونده</option>{availableMembers.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.sport_type || "حوزه عمومی"}</option>)}</select></label>
              <label className="field"><span>حساب کاربری عضو فعال</span><select required value={userId} onChange={(event) => setUserId(event.target.value)}><option value="">انتخاب شناسه حساب</option>{availableCandidates.map((item) => <option key={item.user_id} value={item.user_id}>{item.user_id}</option>)}</select></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !memberId || !userId}>{busy ? "در حال ثبت…" : "اتصال امن پرونده"}</button></div>
            </form>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ACCOUNT LINKS</span><h3>اتصال‌های ثبت‌شده</h3></div><span className="status-chip">{links.length} اتصال</span></div><p className="module-note">این فهرست شامل دعوت‌های در انتظار پذیرش و حساب‌های فعال متصل به پرونده است.</p>
            <div className="table-wrap"><table><thead><tr><th>پرونده</th><th>شناسه حساب متصل</th><th>تاریخ اتصال</th></tr></thead><tbody>
              {links.length ? links.map((item) => <tr key={item.member_id}><td>{members.find((member) => member.id === item.member_id)?.full_name ?? item.member_id}</td><td>{item.user_id}</td><td>{new Date(item.created_at).toLocaleDateString("fa-IR")}</td></tr>) : <tr><td colSpan={3} className="empty-cell">هنوز اتصالی ثبت نشده است.</td></tr>}
            </tbody></table></div>
          </section>
        </>
      )}
      {pendingOperationId && (
        <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">PROVISIONING RECOVERY</span><h3>بازیابی عملیات دعوت</h3></div><span className="status-chip">{pendingOperationState === "needs_review" ? "نیازمند بررسی" : pendingOperationState === "started" ? "ثبت اولیه" : pendingOperationState === "invite_created" ? "دعوت ایجاد شده" : pendingOperationState === "membership_created" ? "عضویت سازمانی ثبت شده" : pendingOperationState === "linked" ? "اتصال ثبت شده" : "در حال پیگیری"}</span></div>
          <p className="module-note">شناسه عملیات: <code>{pendingOperationId}</code>. این اقدام فقط وضعیت دعوت، عضویت و اتصال موجود را تطبیق می‌دهد و دعوت یا حساب جدیدی را کورکورانه ایجاد نمی‌کند.</p>
          <button className="button button-primary" type="button" disabled={busy} onClick={() => void recoverProvisioning()}>{busy ? "در حال بررسی…" : "بررسی و بازیابی امن عملیات"}</button>
        </section>
      )}
      {message && <div className="notice" role="status">{message}</div>}
    </main>
  );
}
