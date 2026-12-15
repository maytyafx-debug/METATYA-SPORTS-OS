"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string; status?: string } | null };
type Row = { id: string; is_public?: boolean; status?: string };
type Summary = { total: number; published: number; drafts: number; pending?: number; error?: string };
type Overview = {
  announcements: Summary; events: Summary; results: Summary;
  directory: Summary; honors: Summary; inquiries: Summary;
};
type FeedStatus = "checking" | "ready" | "unavailable";

const endpoints = [
  { key: "announcements", title: "اخبار و اطلاعیه‌ها", href: "/announcements", description: "ثبت، زمان‌بندی و انتشار خبرهای رسمی" },
  { key: "events", title: "تقویم مسابقات", href: "/#events-calendar", description: "رویدادهای ثبت‌شده و وضعیت نمایش عمومی" },
  { key: "results", title: "نتایج مسابقات", href: "/#results", description: "نتایج ثبت‌شده و انتشار کنترل‌شده" },
  { key: "directory", title: "باشگاه‌ها و مراکز", href: "/directory", description: "فهرست مراکز مجاز برای نمایش عمومی" },
  { key: "honors", title: "مدیریت افتخارات و تالار افتخارات", href: "/honors", description: "پرونده واحد قهرمانان، مدال‌ها، گواهی‌ها و انتشار کنترل‌شده در تالار عمومی" },
  { key: "inquiries", title: "درخواست‌های عضویت", href: "/inquiries", description: "بررسی درخواست‌های ثبت‌شده از درگاه عمومی" },
] as const;

const emptySummary = (): Summary => ({ total: 0, published: 0, drafts: 0 });

async function readRows(path: string, tenantId: string, field: string): Promise<Row[]> {
  const response = await fetch(path, { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "دریافت اطلاعات ناموفق بود.");
  const rows = payload[field];
  return Array.isArray(rows) ? rows as Row[] : [];
}

export default function PublicPortalManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [feedStatus, setFeedStatus] = useState<FeedStatus>("checking");
  const [feedMessage, setFeedMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const loadOverview = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setMessage("");
    const definitions = [
      ["announcements", "/api/sports/announcements", "announcements"],
      ["events", "/api/sports/events", "events"],
      ["results", "/api/sports/results", "results"],
      ["directory", "/api/sports/directory", "entries"],
      ["honors", "/api/sports/honors", "honors"],
      ["inquiries", "/api/sports/public-inquiries", "inquiries"],
    ] as const;
    const next = {} as Overview;
    const results = await Promise.all(definitions.map(async ([key, path, field]) => {
      try {
        const rows = await readRows(path, id, field);
        const isInquiry = key === "inquiries";
        const published = isInquiry ? 0 : rows.filter((row) => row.is_public === true).length;
        const pending = isInquiry ? rows.filter((row) => row.status === "pending" || row.status === "under_review").length : undefined;
        next[key] = { total: rows.length, published, drafts: isInquiry ? 0 : rows.length - published, ...(pending === undefined ? {} : { pending }) };
      } catch (error) {
        next[key] = { ...emptySummary(), error: error instanceof Error ? error.message : "خطای دریافت اطلاعات" };
      }
    }));
    void results;
    setOverview(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[])
          .filter((row) => row.role === "owner" || row.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("برای مشاهده مرکز مدیریت درگاه عمومی، نقش مدیر یا مالک سازمان لازم است.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی مرکز مدیریت ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) { setOverview(null); return; }
    void loadOverview(tenantId);
  }, [tenantId, loadOverview]);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-feed", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { error?: string };
        if (!response.ok) throw new Error(payload.error || "سرویس درگاه عمومی پاسخ‌گو نیست.");
        if (active) { setFeedStatus("ready"); setFeedMessage("سرویس محتوای عمومی پاسخ‌گو است."); }
      })
      .catch((error) => {
        if (active) { setFeedStatus("unavailable"); setFeedMessage(error instanceof Error ? error.message : "اتصال درگاه عمومی برقرار نیست."); }
      });
    return () => { active = false; };
  }, []);

  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const totalPublished = overview ? overview.announcements.published + overview.events.published + overview.results.published + overview.directory.published + overview.honors.published : 0;
  const pending = overview?.inquiries.pending ?? 0;

  return (
    <main className="admin-inquiries public-portal-admin" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">PUBLIC PORTAL CONTROL CENTER</span><h1>مرکز مدیریت درگاه عمومی</h1><p>نمای یکپارچه وضعیت انتشار محتوا و درخواست‌های رسیده از وب‌سایت عمومی.</p></div>
        <div className="public-portal-admin-actions">
          <Link href="/portal" target="_blank" className="button button-primary">مشاهده وب‌سایت عمومی</Link>
          <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
        </div>
      </header>

      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}

      <section className="admin-inquiry-section public-portal-health">
        <h2>وضعیت اتصال درگاه عمومی</h2>
        <article className="admin-inquiry-card">
          <div><strong>سرویس محتوای عمومی</strong><p>{feedMessage || "در حال بررسی اتصال…"}</p></div>
          <span className={feedStatus === "ready" ? "public-portal-status is-ready" : feedStatus === "unavailable" ? "public-portal-status is-error" : "public-portal-status"}>{feedStatus === "ready" ? "پاسخ‌گو" : feedStatus === "unavailable" ? "نیازمند بررسی" : "در حال بررسی"}</span>
        </article>
        <p className="public-portal-note">آمار این صفحه از APIهای مدیریتی سازمان فعال دریافت می‌شود؛ وضعیت سرویس عمومی نیز جداگانه بررسی می‌شود. اگر پیکربندی شناسه سازمان عمومی یا مهاجرت‌های پایگاه داده کامل نباشد، سرویس عمومی ممکن است در دسترس نباشد.</p>
      </section>

      <section className="admin-inquiry-section">
        <div className="public-portal-summary-heading"><h2>خلاصه انتشار</h2><button className="button button-quiet" disabled={!tenantId || loading} onClick={() => void loadOverview(tenantId)}>{loading ? "در حال دریافت…" : "به‌روزرسانی آمار"}</button></div>
        <div className="public-portal-stats">
          <article><span>محتوای منتشرشده</span><strong>{loading ? "—" : totalPublished.toLocaleString("fa-IR")}</strong></article>
          <article><span>درخواست‌های نیازمند بررسی</span><strong>{loading ? "—" : pending.toLocaleString("fa-IR")}</strong></article>
          <article><span>سازمان فعال</span><strong>{selected?.sports_tenants?.name ?? (tenantId ? "انتخاب‌شده" : "انتخاب نشده")}</strong></article>
        </div>
      </section>

      <section className="admin-inquiry-section">
        <h2>مدیریت بخش‌های درگاه</h2>
        {!tenantId ? <p className="public-feed-muted">برای مشاهده آمار، یک سازمان مدیریتی انتخاب کنید.</p> : (
          <div className="public-portal-module-grid">
            {endpoints.map((item) => {
              const stat = overview?.[item.key];
              return <article className="public-portal-module" key={item.key}>
                <div><h3>{item.title}</h3><p>{item.description}</p></div>
                {loading ? <small>در حال دریافت آمار…</small> : stat?.error ? <small className="public-portal-error">{stat.error}</small> : (
                  <div className="public-portal-module-stats">
                    <span>کل: {stat?.total.toLocaleString("fa-IR") ?? "۰"}</span>
                    {item.key === "inquiries" ? <span>در انتظار: {stat?.pending?.toLocaleString("fa-IR") ?? "۰"}</span> : <><span>منتشرشده: {stat?.published.toLocaleString("fa-IR") ?? "۰"}</span><span>پیش‌نویس: {stat?.drafts.toLocaleString("fa-IR") ?? "۰"}</span></>}
                  </div>
                )}
                <Link href={item.href} className="public-portal-module-link">ورود به مدیریت بخش ←</Link>
              </article>;
            })}
          </div>
        )}
      </section>
    </main>
  );
}
