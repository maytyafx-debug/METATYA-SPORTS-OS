"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; membership_number: string | null; category: string | null; status: string; membership_expires_at: string | null };
type Renewal = { id: string; status: string; note: string | null; review_note: string | null; created_at: string; reviewed_at: string | null };
type EventRegistration = { id: string; eventName: string; eventDate: string; status: string; decisionNote: string | null; createdAt: string };
type FacilityBooking = { id: string; facilityName: string; title: string; startsAt: string; endsAt: string; status: string; decisionNote: string | null; createdAt: string };
type CompetitionResult = { id: string; competitionName: string; competitionDate: string; score: number | null; rank: number | null };
type Payload = { error?: string; message?: string; linked?: boolean; member?: Member; renewalRequests?: Renewal[]; competitionResults?: CompetitionResult[]; eventRegistrations?: EventRegistration[]; facilityBookings?: FacilityBooking[]; request?: Renewal };

const statusLabel: Record<string, string> = {
  active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده",
  pending: "در انتظار بررسی", under_review: "در حال بررسی",
  approved: "تأییدشده", rejected: "ردشده", closed: "بسته‌شده",
  submitted: "در انتظار بررسی", withdrawn: "انصراف داده‌شده",
};

export default function AthleteAccountPage() {
  const tenantRequestId = useRef(0);
  const activeTenantId = useRef("");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [requests, setRequests] = useState<Renewal[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<EventRegistration[]>([]);
  const [facilityBookings, setFacilityBookings] = useState<FacilityBooking[]>([]);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [linked, setLinked] = useState(false);
  const [managementAccess, setManagementAccess] = useState(false);

  const apiFetch = useCallback(async (method = "GET", body?: unknown, requestedTenantId = tenantId): Promise<Payload> => {
    if (!requestedTenantId) throw new Error("ابتدا سازمان را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": requestedTenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch("/api/sports/member-self-service", {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (response.status === 401) {
      window.location.assign("/portal/login?next=/portal/account");
      throw new Error("برای ورود به پنل ورزشکاران وارد حساب شوید.");
    }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId]);

  const load = useCallback(async (requestedTenantId = activeTenantId.current, requestId = tenantRequestId.current) => {
    const payload = await apiFetch("GET", undefined, requestedTenantId);
    if (requestId !== tenantRequestId.current || requestedTenantId !== activeTenantId.current) return;
    setLinked(Boolean(payload.linked));
    setMember(payload.member ?? null);
    setRequests(payload.renewalRequests ?? []);
    setCompetitionResults(payload.competitionResults ?? []);
    setEventRegistrations(payload.eventRegistrations ?? []);
    setFacilityBookings(payload.facilityBookings ?? []);
    if (!payload.linked && payload.message) setMessage(payload.message);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/portal/login?next=/portal/account");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        const athleteRows = rows.filter((item) => item.role === "member");
        const hasManagementRole = rows.some((item) => ["owner", "admin", "staff"].includes(item.role));
        if (active) {
          setMemberships(athleteRows);
          setManagementAccess(hasManagementRole && athleteRows.length === 0);
          if (athleteRows.length === 1) { activeTenantId.current = athleteRows[0].tenant_id; setTenantId(athleteRows[0].tenant_id); }
          if (!athleteRows.length && !hasManagementRole) {
            setMessage("حساب شما هنوز به‌عنوان عضو ورزشکار در سازمانی ثبت نشده است.");
          }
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
    const requestId = ++tenantRequestId.current;
    activeTenantId.current = tenantId;
    setLinked(false);
    setMember(null);
    setRequests([]);
    setCompetitionResults([]);
    setEventRegistrations([]);
    setFacilityBookings([]);
    setMessage("");
    if (!tenantId) return;
    void load(tenantId, requestId).catch((error) => {
      if (requestId === tenantRequestId.current) {
        setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
      }
    });
    return () => {
      if (tenantRequestId.current === requestId) tenantRequestId.current += 1;
    };
  }, [tenantId, load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const requestId = tenantRequestId.current;
      const requestedTenantId = activeTenantId.current;
      const payload = await apiFetch("POST", { note }, requestedTenantId);
      if (requestId !== tenantRequestId.current || requestedTenantId !== activeTenantId.current) return;
      setNote("");
      await load(requestedTenantId, requestId);
      if (requestId === tenantRequestId.current) setMessage(payload.message || "درخواست ثبت شد.");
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
        <div className="public-tracking-actions"><button type="button" className="button button-quiet" onClick={async () => { await createSupabaseBrowserClient().auth.signOut(); window.location.assign("/portal/login"); }}>خروج از حساب</button><Link href="/portal" className="public-admin-link">بازگشت به درگاه عمومی</Link></div>
      </header>
      <section className="public-section">
        <div className="public-section-heading"><span className="public-eyebrow">ATHLETE ACCOUNT</span><h1>پنل خدمات ورزشکار</h1><p>مشاهده اطلاعات پایه پرونده و پیگیری درخواست تمدید عضویت.</p></div>
        {managementAccess && memberships.length === 0 ? (
          <div className="notice" role="status">
            این حساب با نقش مدیریتی به سازمان متصل است و پنل خدمات ورزشکار برای حساب‌های دارای نقش «عضو ورزشکار» طراحی شده است.
            <div className="form-actions"><Link className="button button-primary" href="/">ورود به سامانه مدیریت</Link></div>
          </div>
        ) : <>
        {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { tenantRequestId.current += 1; activeTenantId.current = event.target.value; setLinked(false); setMember(null); setRequests([]); setCompetitionResults([]); setEventRegistrations([]); setFacilityBookings([]); setTenantId(event.target.value); setMessage(""); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
        {tenantId && linked && member && <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">MEMBER PROFILE</span><h2>خلاصه پرونده</h2></div><span className="status-chip">{statusLabel[member.status] ?? member.status}</span></div>
            <article className="athlete-id-card" aria-label="کارت دیجیتال ورزشکار">
              <div className="athlete-id-card-top">
                <div className="athlete-id-brand"><span className="athlete-id-mark">M</span><span><strong>METATYA SPORT OS</strong><small>ILAM PROVINCIAL ATHLETE ID</small></span></div>
                <span className="athlete-id-type">کارت دیجیتال ورزشکار</span>
              </div>
              <div className="athlete-id-card-main">
                <div className="athlete-id-avatar" aria-hidden="true">{member.full_name.trim().slice(0, 1) || "و"}</div>
                <div className="athlete-id-primary"><small>نام و نام خانوادگی</small><strong>{member.full_name}</strong><span>شماره عضویت: {member.membership_number || "ثبت نشده"}</span></div>
                <span className="athlete-id-status">{statusLabel[member.status] ?? member.status}</span>
              </div>
              <div className="athlete-id-card-bottom">
                <div><small>رشته ورزشی</small><strong>{member.sport_type || "ثبت نشده"}</strong></div>
                <div><small>رده ورزشی</small><strong>{member.category || "ثبت نشده"}</strong></div>
                <div><small>اعتبار عضویت</small><strong>{member.membership_expires_at ? new Date(member.membership_expires_at).toLocaleDateString("fa-IR") : "ثبت نشده"}</strong></div>
              </div>
              <div className="athlete-id-watermark" aria-hidden="true">M</div>
            </article>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">COMPETITION HISTORY</span><h2>سوابق مسابقات و نتایج</h2></div><span className="status-chip">{competitionResults.length} نتیجه</span></div>
            {competitionResults.length ? <div className="table-wrap"><table><thead><tr><th>نام مسابقه</th><th>امتیاز</th><th>رتبه</th><th>تاریخ</th></tr></thead><tbody>{competitionResults.map((item) => <tr key={item.id}><td>{item.competitionName}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td><td>{new Date(item.competitionDate).toLocaleDateString("fa-IR")}</td></tr>)}</tbody></table></div> : <p className="empty-cell">هنوز نتیجه‌ای برای پرونده شما ثبت نشده است.</p>}
            <p className="module-note">این فهرست فقط از نتایجی ساخته می‌شود که به پرونده متصل به حساب شما تعلق دارند.</p>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">COMPETITION REGISTRATION</span><h2>درخواست‌های مسابقات</h2></div><span className="status-chip">{eventRegistrations.length} درخواست</span></div>
            {eventRegistrations.length ? <div className="record-list">{eventRegistrations.map((item) => <article className="record-row" key={item.id}><div><strong>{item.eventName} — {statusLabel[item.status] ?? item.status}</strong><small>{item.decisionNote || "بدون توضیح بررسی"}</small></div><time>{new Date(item.eventDate).toLocaleDateString("fa-IR")}</time></article>)}</div> : <p className="empty-cell">درخواستی برای شرکت در مسابقات ثبت نشده است.</p>}
            <div className="form-actions"><Link className="button button-quiet" href="/portal/competitions">ثبت‌نام در مسابقات</Link></div>
          </section>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">FACILITY REQUESTS</span><h2>درخواست‌های رزرو اماکن</h2></div><span className="status-chip">{facilityBookings.length} درخواست</span></div>
            {facilityBookings.length ? <div className="record-list">{facilityBookings.map((item) => <article className="record-row" key={item.id}><div><strong>{item.facilityName} — {item.title}</strong><small>{statusLabel[item.status] ?? item.status}{item.decisionNote ? " · " + item.decisionNote : ""}</small></div><time>{new Date(item.startsAt).toLocaleString("fa-IR")} تا {new Date(item.endsAt).toLocaleTimeString("fa-IR")}</time></article>)}</div> : <p className="empty-cell">درخواست رزروی ثبت نشده است.</p>}
            <div className="form-actions"><Link className="button button-quiet" href="/facilities">مشاهده اماکن و رزرو</Link></div>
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
            <div className="record-list">{requests.length ? requests.map((item) => <article className="record-row" key={item.id}><div><strong>{statusLabel[item.status] ?? item.status}</strong><small>{item.note || "بدون توضیحات"}</small>{item.review_note && <small>نتیجه بررسی: {item.review_note}</small>}</div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">درخواستی ثبت نشده است.</p>}</div>
          </section>
        </>}
        {tenantId && !linked && <div className="notice">پرونده ورزشکاری هنوز به حساب شما متصل نشده است. برای اتصال، با مدیر سازمان تماس بگیرید.</div>}
        {message && <p className="public-form-message" role="status">{message}</p>}
        </>}
      </section>
    </main>
  );
}
