"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants?: { id: string; name: string; slug: string; status: string } | null;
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
  const [invitationMemberId, setInvitationMemberId] = useState("");
  const [userId, setUserId] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const dataRequestRef = useRef(0);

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
    if (!tenantId) return;
    const selectedTenantId = tenantId;
    const requestId = ++dataRequestRef.current;
    const payload = await apiFetch();
    if (requestId !== dataRequestRef.current || selectedTenantId !== tenantId) return;
    setMembers(payload.members ?? []);
    setCandidates(payload.candidates ?? []);
    setLinks(payload.links ?? []);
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
          .select("tenant_id,role,sports_tenants!inner(id,name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active").eq("sports_tenants.slug", "ilam-shooting");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        const managers = rows.filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");
        if (active) {
          setMemberships(managers);
          if (managers.length === 1) setTenantId(managers[0].tenant_id);
          if (!managers.length) setMessage("این حساب عضویت فعال مدیریتی در هیئت تیراندازی استان ایلام ندارد.");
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
    setMembers([]); setCandidates([]); setLinks([]); setMemberId(""); setInvitationMemberId(""); setUserId("");
    if (!tenantId) {
      dataRequestRef.current += 1;
      return;
    }
    let active = true;
    void load().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
    });
    return () => {
      active = false;
      dataRequestRef.current += 1;
    };
  }, [tenantId, load]);

  async function provisionAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/member-accounts/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          member_id: invitationMemberId,
          email: newEmail,
        }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; user_id?: string; message?: string; state?: string };
      if (!response.ok) throw new Error(payload.error || "ساخت حساب انجام نشد.");
      setNewEmail("");
      setInvitationMemberId("");
      const resultMessage = payload.error || payload.message || "دعوت‌نامه ارسال شد؛ پس از تأیید ایمیل و پذیرش دعوت، دسترسی ورزشکار فعال می‌شود.";
      setMessage(resultMessage);
      try {
        await load();
      } catch {
        setMessage(resultMessage + " فهرست اتصال‌ها تازه نشد؛ برای مشاهده وضعیت، صفحه را دوباره بارگذاری کنید و دعوت دیگری ارسال نکنید.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ساخت حساب ورزشکار ناموفق بود.");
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
      setMessage("اتصال پرونده به حساب با موفقیت ثبت شد.");
      try {
        await load();
      } catch {
        setMessage("اتصال پرونده به حساب ثبت شد، اما فهرست تازه نشد؛ صفحه را دوباره بارگذاری کنید.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "اتصال پرونده انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  const linkedMembers = new Set(links.map((item) => item.member_id));
  const linkedUsers = new Set(links.map((item) => item.user_id));
  const availableMembers = members.filter((item) => item.status === "active" && !linkedMembers.has(item.id));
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
          <select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setMemberId(""); setInvitationMemberId(""); setUserId(""); setNewEmail(""); setMessage(""); }}>
            <option value="">انتخاب سازمان</option>
            {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
          </select>
        </label>
      )}
      {tenantId && (
        <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ACCOUNT PROVISIONING</span><h3>ساخت حساب ورود ورزشکار</h3></div><span className="status-chip">فقط مالک یا مدیر</span></div>
            <p className="module-note">برای ایمیل ورزشکار یا سرپرست مجاز دعوت‌نامه ارسال می‌شود و پرونده در همین سازمان به آن متصل خواهد شد. دسترسی فقط پس از تأیید ایمیل و پذیرش دعوت فعال می‌شود؛ مدیر برای ورزشکار رمز تعیین نمی‌کند. اگر ایمیل از قبل حساب داشته باشد، از بخش اتصال حساب موجود استفاده کنید.</p>
            <form className="form-grid" onSubmit={provisionAccount}>
              <label className="field"><span>پرونده ورزشکار</span><select required value={invitationMemberId} onChange={(event) => setInvitationMemberId(event.target.value)}><option value="">انتخاب پرونده</option>{availableMembers.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.sport_type || "حوزه عمومی"}</option>)}</select></label>
              <label className="field"><span>ایمیل ورود</span><input type="email" required autoComplete="off" maxLength={254} value={newEmail} onChange={(event) => setNewEmail(event.target.value)} /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !invitationMemberId || !newEmail}>{busy ? "در حال ارسال دعوت‌نامه…" : "ارسال دعوت‌نامه و اتصال پرونده"}</button></div>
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
            <div className="section-heading"><div><span className="eyebrow">ACTIVE LINKS</span><h3>اتصال‌های ثبت‌شده</h3></div><span className="status-chip">{links.length} اتصال</span></div>
            <div className="table-wrap"><table><thead><tr><th>پرونده</th><th>شناسه حساب متصل</th><th>تاریخ اتصال</th></tr></thead><tbody>
              {links.length ? links.map((item) => <tr key={item.member_id}><td>{members.find((member) => member.id === item.member_id)?.full_name ?? item.member_id}</td><td>{item.user_id}</td><td>{new Date(item.created_at).toLocaleDateString("fa-IR")}</td></tr>) : <tr><td colSpan={3} className="empty-cell">هنوز اتصالی ثبت نشده است.</td></tr>}
            </tbody></table></div>
          </section>
        </>
      )}
      {message && <div className="notice" role="status">{message}</div>}
    </main>
  );
}
