"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; membership_number: string | null; category: string | null; status: string };
type Result = { id: string; member_id: string; event_id: string; score: number | null; rank: number | null; created_at: string };
type EventRow = { id: string; title: string; event_date: string };
const statusLabel: Record<string, string> = { active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده", pending: "در انتظار بررسی" };

export default function TalentDevelopmentPage() {
  const tenantRequestId = useRef(0);
  const activeTenantId = useRef("");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const requestId = ++tenantRequestId.current;
    setLoading(true);
    setMessage("");
    try {
      const headers = { "x-tenant-id": id };
      const responses = await Promise.all([
        fetch("/api/sports/members", { headers, cache: "no-store" }),
        fetch("/api/sports/results", { headers, cache: "no-store" }),
        fetch("/api/sports/events", { headers, cache: "no-store" }),
      ]);
      const payloads = await Promise.all(responses.map(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "دریافت داده‌های استعدادیابی ناموفق بود.");
        return data;
      }));
      if (requestId !== tenantRequestId.current || id !== activeTenantId.current) return;
      setMembers(payloads[0].members ?? []);
      setResults(payloads[1].results ?? []);
      setEvents(payloads[2].events ?? []);
    } catch (error) {
      if (requestId === tenantRequestId.current && id === activeTenantId.current) {
        setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود.");
      }
    } finally {
      if (requestId === tenantRequestId.current && id === activeTenantId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!rows.length) throw new Error("حساب شما به سازمان فعالی متصل نیست.");
        if (active) {
          setMemberships(rows);
          if (rows.length === 1) { activeTenantId.current = rows[0].tenant_id; setTenantId(rows[0].tenant_id); }
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    activeTenantId.current = tenantId;
    if (!tenantId) {
      tenantRequestId.current += 1;
      setMembers([]);
      setResults([]);
      setEvents([]);
      setLoading(false);
      return;
    }
    void load(tenantId);
    return () => { tenantRequestId.current += 1; };
  }, [tenantId, load]);

  const eventNames = useMemo(() => new Map(events.map((event) => [event.id, event.title])), [events]);
  const summaries = useMemo(() => {
    return members.map((member) => {
      const history = results.filter((result) => result.member_id === member.id);
      const ranks = history.map((result) => result.rank).filter((rank): rank is number => rank !== null);
      return { ...member, resultCount: history.length, bestRank: ranks.length ? Math.min(...ranks) : null };
    });
  }, [members, results]);
  const sportGroups = useMemo(() => {
    const groups = new Map<string, number>();
    for (const member of members) {
      const key = member.sport_type?.trim() || "رشته ثبت‌نشده";
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    return [...groups.entries()].sort((a, b) => b[1] - a[1]);
  }, [members]);

  return (
    <main className="content-area" dir="rtl">
      <header className="welcome-row">
        <div><span className="eyebrow">ATHLETE DEVELOPMENT INTELLIGENCE</span><h1>داشبورد استعدادیابی و مسیر رشد</h1><p>نمایش داده‌های واقعی پرونده ورزشکاران و سوابق مسابقات سازمان فعال.</p></div>
        <Link href="/" className="button button-quiet">بازگشت به مدیریت</Link>
      </header>
      {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { tenantRequestId.current += 1; activeTenantId.current = event.target.value; setMembers([]); setResults([]); setEvents([]); setLoading(Boolean(event.target.value)); setMessage(""); setTenantId(event.target.value); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id} — {item.role}</option>)}</select></label>}
      {message && <div className="notice" role="status">{message}</div>}
      {tenantId && <>
        <section className="stats-grid">
          <article className="stat-card"><span>ورزشکاران ثبت‌شده</span><strong>{members.length.toLocaleString("fa-IR")}</strong><small>پرونده‌های قابل مشاهده</small></article>
          <article className="stat-card"><span>سوابق نتیجه</span><strong>{results.length.toLocaleString("fa-IR")}</strong><small>نتایج ثبت‌شده در سازمان</small></article>
          <article className="stat-card"><span>رشته‌های دارای پرونده</span><strong>{sportGroups.filter(([name]) => name !== "رشته ثبت‌نشده").length.toLocaleString("fa-IR")}</strong><small>بر اساس رشته ثبت‌شده</small></article>
          <article className="stat-card stat-card-accent"><span>ورزشکاران دارای سابقه</span><strong>{summaries.filter((item) => item.resultCount > 0).length.toLocaleString("fa-IR")}</strong><small>حداقل یک نتیجه ثبت‌شده</small></article>
        </section>
        <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">SPORT DISTRIBUTION</span><h2>توزیع پرونده‌ها بر اساس رشته</h2></div><span className="status-chip">داده ثبت‌شده</span></div>
          <div className="module-grid">{sportGroups.map(([sport, count]) => <article className="module-card" key={sport}><h3>{sport}</h3><strong>{count.toLocaleString("fa-IR")} ورزشکار</strong></article>)}</div>
        </section>
        <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">ATHLETE PROGRESS RECORDS</span><h2>پرونده عملکرد و مسیر پیگیری</h2></div><span className="status-chip">{summaries.length.toLocaleString("fa-IR")} پرونده</span></div>
          {loading ? <p className="empty-cell">در حال دریافت اطلاعات…</p> : <div className="table-wrap"><table><thead><tr><th>ورزشکار</th><th>رشته</th><th>رده</th><th>وضعیت</th><th>تعداد نتایج</th><th>بهترین رتبه ثبت‌شده</th></tr></thead><tbody>{summaries.map((item) => <tr key={item.id}><td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{item.category || "—"}</td><td>{statusLabel[item.status] ?? item.status}</td><td>{item.resultCount.toLocaleString("fa-IR")}</td><td>{item.bestRank ?? "ثبت نشده"}</td></tr>)}</tbody></table></div>}
        </section>
        <section className="content-panel">
          <div className="section-heading"><div><span className="eyebrow">COMPETITION EVIDENCE</span><h2>آخرین سوابق مسابقات</h2></div></div>
          <div className="record-list">{results.slice(0, 12).map((item) => <article className="record-row" key={item.id}><div><strong>{members.find((member) => member.id === item.member_id)?.full_name ?? "ورزشکار"}</strong><small>{eventNames.get(item.event_id) ?? "مسابقه ثبت‌شده"}</small></div><span>{item.rank ? `رتبه ${item.rank}` : item.score ?? "بدون امتیاز"}</span></article>)}{!results.length && <p className="empty-cell">هنوز نتیجه‌ای برای نمایش ثبت نشده است.</p>}</div>
        </section>
      </>}
      <p className="module-note">این نسخه، پایش اولیه مبتنی بر پرونده و نتایج ثبت‌شده است؛ امتیازدهی استعداد، ارزیابی تخصصی، نقشه شهرستانی و برنامه رشد فردی تا زمان وجود داده‌ها و گردش‌کار مصوب، فعال یا استنباط نمی‌شوند.</p>
    </main>
  );
}
