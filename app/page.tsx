"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants: { id: string; name: string; slug: string; status: string } | null;
};
type Member = {
  id: string;
  full_name: string;
  sport_type: string | null;
  membership_number: string | null;
  category: string | null;
  status: string;
};
type SportEvent = {
  id: string;
  title: string;
  sport_type: string | null;
  event_date: string;
  location: string | null;
  status: string;
};
type SportResult = {
  id: string;
  member_id: string;
  event_id: string;
  score: number | null;
  rank: number | null;
  notes: string | null;
  created_at: string;
};
type DashboardTotals = { members: number; events: number; results: number; facilities: number; bookings: number };
type Payload = {
  error?: string;
  members?: Member[];
  events?: SportEvent[];
  results?: SportResult[];
  report?: { totals: DashboardTotals };
};

const navigation = [
  { id: "overview", title: "داشبورد مرکزی", group: "مدیریت" },
  { id: "organization", title: "ساختار سازمانی", group: "مدیریت" },
  { id: "athletes", title: "بانک اطلاعات ورزشکاران", group: "بانک اطلاعات" },
  { id: "coaches", title: "بانک اطلاعات مربیان", group: "بانک اطلاعات" },
  { id: "referees", title: "بانک اطلاعات داوران", group: "بانک اطلاعات" },
  { id: "honors", title: "افتخارات و گواهی‌ها", group: "بانک اطلاعات" },
  { id: "hall-of-fame", title: "مدیریت تالار افتخارات", group: "بانک اطلاعات" },
  { id: "talent-development", title: "استعدادیابی و مسیر رشد", group: "مدیریت" },
  { id: "competitions", title: "مدیریت مسابقات و ثبت‌نام", group: "عملیات" },
  { id: "facilities", title: "مدیریت سالن‌ها و رزرو", group: "عملیات" },
  { id: "fees", title: "شهریه و پرداخت‌ها", group: "عملیات" },
  { id: "documents", title: "اسناد و مکاتبات", group: "پشتیبانی" },
  { id: "finance", title: "امور مالی", group: "پشتیبانی" },
  { id: "assets", title: "اموال و امکانات", group: "پشتیبانی" },
  { id: "communications", title: "ارتباطات و اطلاع‌رسانی", group: "پشتیبانی" },
  { id: "reports", title: "گزارش‌ها و تحلیل‌ها", group: "مدیریت" },
  { id: "global-sites", title: "سایت‌ها و مراجع جهانی", group: "پشتیبانی" },
  { id: "security", title: "کاربران و امنیت", group: "مدیریت" },
  { id: "settings", title: "تنظیمات سامانه", group: "مدیریت" },
] as const;

const moduleRoutes: Record<string, string> = { honors: "/honors", "hall-of-fame": "/admin/hall-of-fame", "talent-development": "/talent-development", facilities: "/facilities", reports: "/reports", "global-sites": "/global-sites" };

const plannedModules: Record<string, { description: string; status: string }> = {
  organization: { description: "مدیریت سطوح استانی، شهرستانی، واحدها و محدوده فعالیت هر سازمان.", status: "نیازمند تکمیل" },
  coaches: { description: "پرونده تخصصی مربیان، مدارک، سوابق فعالیت و وضعیت اعتبار.", status: "در نقشه اجرا" },
  referees: { description: "بانک اطلاعات عوامل داوری، مدارک، درجات و سوابق ارزیابی.", status: "در نقشه اجرا" },
  honors: { description: "ثبت و مدیریت افتخارات، مقام‌ها، مدال‌ها، مستندات و انتشار کنترل‌شده در ویترین عمومی.", status: "API و صفحه مدیریت موجود" },
  "hall-of-fame": { description: "مدیریت پرونده قهرمانان، تصویر، مدال، مدرک و تأیید انتشار در تالار عمومی.", status: "ساختار اولیه؛ نیازمند فعال‌سازی SQL" },
  "talent-development": { description: "پایش پرونده ورزشکاران و سوابق مسابقات؛ ارزیابی تخصصی و برنامه رشد پس از تکمیل داده و گردش‌کار مربوط.", status: "داشبورد پایش اولیه اضافه شد" },
  competitions: { description: "تقویم رقابت‌ها، دریافت درخواست، بررسی مدارک و نهایی‌سازی ثبت‌نام.", status: "نیازمند API اختصاصی" },
  fees: { description: "تعریف تعرفه، صدور صورتحساب، پیگیری وضعیت و رسید پرداخت.", status: "نیازمند اتصال مالی" },
  documents: { description: "ثبت و پیگیری نامه‌ها، اسناد، ارجاع‌ها و گردش مکاتبات.", status: "در نقشه اجرا" },
  finance: { description: "بودجه، دریافت‌ها، هزینه‌ها و گزارش‌های مالی با دسترسی تفکیک‌شده.", status: "در نقشه اجرا" },
  assets: { description: "فهرست اموال، اماکن، تجهیزات، تحویل و سوابق نگهداری.", status: "در نقشه اجرا" },
  communications: { description: "اطلاعیه‌ها، پیام‌ها، اعلان‌ها و یادآوری‌های زمان‌بندی‌شده.", status: "در نقشه اجرا" },
  facilities: { description: "ثبت سالن‌ها و اماکن، درخواست رزرو، تأیید مسئول و جلوگیری از تداخل زمان‌بندی.", status: "API و صفحه رزرو اضافه شد" },
  reports: { description: "گزارش‌های تجمیعی اعضا، رویدادها، نتایج، سالن‌ها و رزروها با فیلتر تاریخ و خروجی CSV.", status: "API و صفحه گزارش‌گیری اضافه شد" },
  "global-sites": { description: "فهرست مراجع و وب‌سایت‌های بین‌المللی ورزش؛ نشانی‌ها فعلاً عمداً خالی هستند و اتصال خارجی فعال نیست.", status: "ساختار اولیه؛ لینک‌ها ثبت نشده‌اند" },
  security: { description: "مدیریت کاربران، نقش‌ها، مجوزها و سوابق رویدادهای حساس.", status: "نیازمند تکمیل کنترل دسترسی" },
  settings: { description: "تنظیمات سازمان، تقویم، دسته‌بندی‌ها و پیکربندی ماژول‌ها.", status: "در نقشه اجرا" },
};

export default function DashboardPage() {
  const router = useRouter();
  const tenantRequestId = useRef(0);
  const activeTenantId = useRef("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeUserId, setActiveUserId] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [results, setResults] = useState<SportResult[]>([]);
  const [stats, setStats] = useState<DashboardTotals | null>(null);
  const [statsError, setStatsError] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberSportType, setMemberSportType] = useState("");
  const [memberSportCatalogueId, setMemberSportCatalogueId] = useState("");
  const [eventSportType, setEventSportType] = useState("");
  const [eventSportCatalogueId, setEventSportCatalogueId] = useState("");
  const [membershipNumber, setMembershipNumber] = useState("");
  const [category, setCategory] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [resultMember, setResultMember] = useState("");
  const [resultEvent, setResultEvent] = useState("");
  const [resultScore, setResultScore] = useState("");
  const [resultRank, setResultRank] = useState("");
  const [resultNotes, setResultNotes] = useState("");
  const [message, setMessage] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");

  const moduleRoadmap: Record<string, string[]> = {
    coaches: ["پرونده تخصصی و مدارک", "تأیید صلاحیت و سوابق", "اتصال به تیم‌ها و برنامه‌ها"],
    referees: ["پرونده و درجات حرفه‌ای", "تخصیص به رویدادها", "ثبت ارزیابی و سوابق"],
    honors: ["ثبت افتخار و رویداد", "بارگذاری مستندات", "بررسی رضایت و انتشار عمومی"],
    "hall-of-fame": ["ثبت مشخصات قهرمان و رشته", "بارگذاری تصویر و مدرک", "تأیید مدیر و نمایش عمومی"],
    "talent-development": ["تجمیع پرونده و سوابق مسابقات", "پایش شاخص‌های ثبت‌شده", "تکمیل ارزیابی و مسیر رشد با داده معتبر"],
    competitions: ["تعریف رویداد و شرایط", "دریافت و بررسی درخواست", "تأیید نهایی و اطلاع‌رسانی"],
    fees: ["تعریف تعرفه و صورتحساب", "اتصال امن به درگاه", "رسید و تطبیق مالی"],
    organization: ["تعریف سطوح و واحدها", "تعیین مدیر و محدوده", "کنترل ارتباطات سازمانی"],
    documents: ["ثبت و شماره‌گذاری", "ارجاع و گردش کار", "بایگانی و جست‌وجو"],
    finance: ["تعریف سرفصل‌ها", "ثبت و تأیید اسناد", "گزارش و تطبیق"],
    assets: ["ثبت دارایی و مکان", "تحویل و نگهداری", "ممیزی و گزارش"],
    communications: ["مدیریت اطلاعیه", "تنظیم مخاطب و رضایت", "پیگیری تحویل پیام"],
    reports: ["تعریف شاخص و فیلتر", "کنترل سطح دسترسی", "خروجی و منشأ داده"],
    security: ["مدیریت نقش و مجوز", "بازبینی دسترسی", "ثبت رخدادهای ممیزی"],
    settings: ["پیکربندی سازمان", "نسخه‌بندی تنظیمات", "تاریخچه و بازگشت کنترل‌شده"],
  };

  const filteredModules = useMemo(() => {
    const query = moduleSearch.trim().toLocaleLowerCase("fa");
    return navigation.filter((item) => {
      if (item.id === "overview" || item.id === "athletes") return false;
      if (!query) return true;
      const detail = plannedModules[item.id];
      return [item.title, detail?.description, detail?.status].some((value) =>
        value?.toLocaleLowerCase("fa").includes(query),
      );
    });
  }, [moduleSearch]);

  const selected = useMemo(
    () => memberships.find((item) => item.tenant_id === tenantId),
    [memberships, tenantId],
  );

  const apiFetch = useCallback(async (path: string, init: RequestInit = {}): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers(init.headers);
    headers.set("x-tenant-id", tenantId);
    if (init.body) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, cache: "no-store" });
    const payload = (await response.json()) as Payload;
    if (response.status === 401) {
      router.replace("/login");
      throw new Error("نشست شما منقضی شده است.");
    }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId, router]);

  const loadData = useCallback(async (requestId?: number) => {
    const requestedTenantId = tenantId;
    if (requestedTenantId !== activeTenantId.current) return;
    const activeRequestId = requestId ?? ++tenantRequestId.current;
    const [memberPayload, eventPayload, resultPayload] = await Promise.all([
      apiFetch("/api/sports/members"),
      apiFetch("/api/sports/events"),
      apiFetch("/api/sports/results"),
    ]);
    if (activeRequestId !== tenantRequestId.current || requestedTenantId !== activeTenantId.current) return;
    setMembers(memberPayload.members ?? []);
    setEvents(eventPayload.events ?? []);
    setResults(resultPayload.results ?? []);
  }, [apiFetch, tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        if (active) setActiveUserId(user.id);
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,slug,status)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        if (!data?.length) {
          if (active) setMessage("حساب شما هنوز به هیچ سازمان فعالی متصل نشده است.");
          return;
        }
        const rows = data as unknown as Membership[];
        if (active) {
          setMemberships(rows);
          let lastTenantId = "";
          try {
            lastTenantId = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id) ?? "";
          } catch {
            // Storage may be unavailable; organization selection remains usable for this session.
          }
          const rememberedMembership = rows.find((item) => item.tenant_id === lastTenantId);
          if (rememberedMembership) {
            activeTenantId.current = rememberedMembership.tenant_id;
            setTenantId(rememberedMembership.tenant_id);
          } else if (lastTenantId) {
            try {
              window.localStorage.removeItem("metatya:sports-os:last-tenant:" + user.id);
            } catch {
              // Ignore unavailable browser storage.
            }
          }
          if (!rememberedMembership && rows.length === 1) { activeTenantId.current = rows[0].tenant_id; setTenantId(rows[0].tenant_id); }
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "خطای ارتباط با سرویس");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) {
      setStats(null);
      setStatsError("");
      return;
    }
    let active = true;
    setStats(null);
    setStatsError("");
    void apiFetch("/api/sports/reports").then((payload) => {
      if (active) {
        setStats(payload.report?.totals ?? null);
        if (!payload.report?.totals) setStatsError("آمار تجمیعی از سرویس دریافت نشد.");
      }
    }).catch((error) => {
      if (active) setStatsError(error instanceof Error ? error.message : "دریافت آمار ناموفق بود.");
    });
    return () => { active = false; };
  }, [tenantId, apiFetch]);

  useEffect(() => {
    if (!tenantId) {
      tenantRequestId.current += 1;
      setMembers([]); setEvents([]); setResults([]);
      return;
    }
    const requestId = ++tenantRequestId.current;
    let active = true;
    void loadData(requestId).catch((error) => {
      if (active && requestId === tenantRequestId.current) {
        setMessage(error instanceof Error ? error.message : "خطای دریافت اطلاعات");
      }
    });
    return () => {
      active = false;
      if (tenantRequestId.current === requestId) tenantRequestId.current += 1;
    };
  }, [tenantId, loadData]);

  async function post(path: string, body: unknown) {
    return apiFetch(path, { method: "POST", body: JSON.stringify(body) });
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await post("/api/sports/members", {
        full_name: memberName,
        sport_type: memberSportType.trim() || null,
        sport_catalogue_id: memberSportCatalogueId || null,
        membership_number: membershipNumber.trim() || null,
        category: category.trim() || null,
      });
      setMemberName("");
      setMemberSportType("");
      setMemberSportCatalogueId("");
      setMembershipNumber("");
      setCategory("");
      await loadData();
      setMessage("پرونده عضو با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت اطلاعات ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const date = new Date(eventDate);
      if (Number.isNaN(date.getTime())) throw new Error("تاریخ رویداد معتبر نیست.");
      await post("/api/sports/events", {
        title: eventTitle,
        sport_type: eventSportType.trim() || null,
        sport_catalogue_id: eventSportCatalogueId || null,
        event_date: date.toISOString(),
      });
      setEventTitle("");
      setEventDate("");
      setEventSportType("");
      setEventSportCatalogueId("");
      await loadData();
      setMessage("رویداد با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت رویداد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function submitResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await post("/api/sports/results", {
        member_id: resultMember,
        event_id: resultEvent,
        score: resultScore === "" ? null : Number(resultScore),
        rank: resultRank === "" ? null : Number(resultRank),
        notes: resultNotes,
      });
      setResultScore("");
      setResultRank("");
      setResultNotes("");
      await loadData();
      setMessage("نتیجه با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (!ready) {
    return <main className="loading-screen"><div className="loading-card">در حال آماده‌سازی پنل مدیریت…</div></main>;
  }

  const memberNameById = (id: string) => members.find((item) => item.id === id)?.full_name ?? "عضو";
  const eventTitleById = (id: string) => events.find((item) => item.id === id)?.title ?? "رویداد";

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <Link href="/" className="brand-lockup">
          <span className="brand-mark">M</span>
          <span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span>
        </Link>
        <div className="sidebar-caption">منوی سامانه</div>
        <nav className="side-nav" aria-label="منوی اصلی">
          {navigation.map((item, index) => (
            <a key={item.id} className={index === 0 ? "nav-link active" : "nav-link"} href={`#${item.id}`}>
              <span className="nav-number">{String(index + 1).padStart(2, "0")}</span>
              <span>{item.title}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="online-dot" /> اتصال پنل برقرار است
          <small>نسخه پایه مدیریتی</small>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div>
            <span className="topbar-kicker">ILAM PROVINCIAL SPORTS BOARD</span>
            <h1>سامانه مدیریت هیئت ورزشی استان ایلام</h1>
          </div>
          <div className="topbar-actions"> 
            <Link href="/public-portal" className="button button-primary">مرکز مدیریت درگاه عمومی</Link>
            <Link href="/public" className="button button-quiet">مشاهده وب‌سایت عمومی</Link>
            <details className="topbar-menu">
              <summary className="button button-quiet">دسترسی‌های مدیریتی</summary>
              <nav className="topbar-menu-panel" aria-label="دسترسی‌های مدیریتی">
                <Link href="/inquiries" className="button button-quiet">درخواست‌های عمومی</Link>
                <Link href="/publication" className="button button-quiet">مدیریت انتشار</Link>
                <Link href="/announcements" className="button button-quiet">اخبار و اطلاعیه‌ها</Link>
                <Link href="/directory" className="button button-quiet">باشگاه‌ها و مراکز</Link>
                <Link href="/honors" className="button button-quiet">ویترین افتخارات</Link>
                <Link href="/member-access" className="button button-quiet">اتصال حساب ورزشکاران</Link>
                <Link href="/membership-renewals" className="button button-quiet">مدیریت تمدید عضویت</Link>
                <Link href="/portal/account" className="button button-quiet">پنل شخصی ورزشکار</Link>
                <Link href="/talent-development" className="button button-quiet">داشبورد استعدادیابی</Link>
                <Link href="/football/dashboard" className="button button-quiet">ماژول فوتبال</Link>
                <Link href="/volleyball" className="button button-quiet">ماژول والیبال</Link>
                <Link href="/facilities" className="button button-quiet">رزرو سالن‌ها</Link>
                <Link href="/reports" className="button button-quiet">گزارش‌گیری</Link>
                <Link href="/global-sites" className="button button-quiet">مراجع جهانی ورزش</Link>
              </nav>
            </details>
            {memberships.length > 1 && (
              <label className="tenant-picker">
                <span>سازمان فعال</span>
                <select value={tenantId} onChange={(event) => {
                  const nextTenantId = event.target.value;
                  tenantRequestId.current += 1;
                  activeTenantId.current = nextTenantId;
                  setMessage("");
                  setResultMember("");
                  setResultEvent("");
                  if (activeUserId) {
                    const storageKey = "metatya:sports-os:last-tenant:" + activeUserId;
                    if (nextTenantId) window.localStorage.setItem(storageKey, nextTenantId);
                    else window.localStorage.removeItem(storageKey);
                  }
                  setMembers([]);
                  setEvents([]);
                  setResults([]);
                  setStats(null);
                  setStatsError("");
                  setTenantId(nextTenantId);
                  setMessage("");
                }}>
                  <option value="">انتخاب سازمان</option>
                  {memberships.map((item) => (
                    <option key={item.tenant_id} value={item.tenant_id}>
                      {item.sports_tenants?.name ?? item.tenant_id} — {item.role}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="button button-quiet" onClick={signOut}>خروج</button>
          </div>
        </header>

        <main className="content-area">
          {selected && (
            <div className="organization-strip">
              <span>سازمان فعال</span>
              <strong>{selected.sports_tenants?.name ?? "سازمان انتخاب‌شده"}</strong>
              <span className="role-chip">نقش: {selected.role}</span>
            </div>
          )}

          <section className="welcome-row" id="overview">
            <div>
              <span className="eyebrow">مرکز فرماندهی و مدیریت</span>
              <h2>نمای کلی عملکرد سامانه</h2>
              <p>نمایی یکپارچه از داده‌های ثبت‌شده و دسترسی‌های سازمان فعال.</p>
            </div>
            <div className="date-chip">پنل مدیریتی استان ایلام</div>
          </section>

          {memberships.length > 1 && !tenantId && (
            <div className="notice">برای مشاهده اطلاعات، ابتدا سازمان فعال را انتخاب کنید.</div>
          )}

          {tenantId && (
            <>
              <section className="stats-grid" aria-label="آمار پایه">
                <article className="stat-card"><span>پرونده اعضا</span><strong>{stats ? stats.members.toLocaleString("fa-IR") : "—"}</strong><small>آمار تجمیعی سازمان فعال</small></article>
                <article className="stat-card"><span>رویدادهای ثبت‌شده</span><strong>{stats ? stats.events.toLocaleString("fa-IR") : "—"}</strong><small>آمار تجمیعی سازمان فعال</small></article>
                <article className="stat-card"><span>نتایج ثبت‌شده</span><strong>{stats ? stats.results.toLocaleString("fa-IR") : "—"}</strong><small>آمار تجمیعی سازمان فعال</small></article>
                <article className="stat-card stat-card-accent"><span>وضعیت سازمان</span><strong>فعال</strong><small>بر اساس عضویت معتبر حساب</small></article>
              </section>
              {statsError && <p className="module-note" role="status">{statsError}</p>}

              <section className="content-panel" id="athletes">
                <div className="section-heading">
                  <div><span className="eyebrow">PEOPLE DIRECTORY</span><h3>بانک اطلاعات ورزشکاران و اعضا</h3></div>
                  <span className="status-chip status-live">اتصال به API موجود</span>
                </div>
                <form className="form-grid" onSubmit={submitMember}>
                  <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={memberName} onChange={(event) => setMemberName(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={memberSportCatalogueId} onChange={(id, name) => { setMemberSportCatalogueId(id); setMemberSportType(name); }} />
                  {!memberSportCatalogueId && <label className="field"><span>رشته یا حوزه فعالیت (متن آزاد)</span><input maxLength={100} value={memberSportType} onChange={(event) => setMemberSportType(event.target.value)} /></label>}
                  <label className="field"><span>شماره عضویت</span><input maxLength={50} value={membershipNumber} onChange={(event) => setMembershipNumber(event.target.value)} /></label>
                  <label className="field"><span>رده یا گروه</span><input maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت پرونده عضو</button></div>
                </form>
                <div className="table-wrap">
                  <table><thead><tr><th>نام</th><th>حوزه فعالیت</th><th>شماره عضویت</th><th>وضعیت</th></tr></thead>
                    <tbody>{members.length ? members.map((item) => <tr key={item.id}><td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{item.membership_number || "—"}</td><td><span className="table-status">{item.status}</span></td></tr>) : <tr><td colSpan={4} className="empty-cell">هنوز پرونده‌ای ثبت نشده است.</td></tr>}</tbody>
                  </table>
                </div>
              </section>

              <section className="content-panel" id="events-calendar">
                <div className="section-heading">
                  <div><span className="eyebrow">EVENTS & CALENDAR</span><h3>رویدادها و تقویم اجرایی</h3></div>
                  <span className="status-chip status-live">ثبت رویداد فعال</span>
                </div>
                <form className="form-grid" onSubmit={submitEvent}>
                  <label className="field"><span>عنوان رویداد</span><input required minLength={2} maxLength={200} value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={eventSportCatalogueId} onChange={(id, name) => { setEventSportCatalogueId(id); setEventSportType(name); }} />
                  {!eventSportCatalogueId && <label className="field"><span>رشته یا حوزه رویداد (متن آزاد)</span><input maxLength={100} value={eventSportType} onChange={(event) => setEventSportType(event.target.value)} /></label>}
                  <label className="field"><span>تاریخ و ساعت</span><input type="datetime-local" required value={eventDate} onChange={(event) => setEventDate(event.target.value)} /></label>
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت رویداد</button></div>
                </form>
                <div className="record-list">
                  {events.length ? events.map((item) => <article className="record-row" key={item.id}><div><strong>{item.title}</strong><small>{item.sport_type || "حوزه عمومی"}</small></div><time>{new Date(item.event_date).toLocaleDateString("fa-IR")}</time></article>) : <p className="empty-cell">رویدادی ثبت نشده است.</p>}
                </div>
                <p className="module-note">فرآیند ثبت‌نام رقابت‌ها، بررسی مدارک و پرداخت هنوز به API مستقل نیاز دارد و در این نسخه فعال اعلام نمی‌شود.</p>
              </section>

              <section className="content-panel" id="results">
                <div className="section-heading">
                  <div><span className="eyebrow">PERFORMANCE RECORDS</span><h3>ثبت و مشاهده نتایج</h3></div>
                  <span className="status-chip status-live">اتصال به API موجود</span>
                </div>
                {members.length === 0 || events.length === 0 ? <p className="empty-cell">برای ثبت نتیجه، ابتدا یک عضو و یک رویداد ثبت کنید.</p> : (
                  <form className="form-grid" onSubmit={submitResult}>
                    <label className="field"><span>عضو</span><select required value={resultMember} onChange={(event) => setResultMember(event.target.value)}><option value="">انتخاب عضو</option>{members.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
                    <label className="field"><span>رویداد</span><select required value={resultEvent} onChange={(event) => setResultEvent(event.target.value)}><option value="">انتخاب رویداد</option>{events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                    <label className="field"><span>امتیاز یا رکورد</span><input type="number" step="0.001" value={resultScore} onChange={(event) => setResultScore(event.target.value)} /></label>
                    <label className="field"><span>رتبه</span><input type="number" min="1" step="1" value={resultRank} onChange={(event) => setResultRank(event.target.value)} /></label>
                    <label className="field field-wide"><span>توضیحات</span><input maxLength={2000} value={resultNotes} onChange={(event) => setResultNotes(event.target.value)} /></label>
                    <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت نتیجه</button></div>
                  </form>
                )}
                <div className="record-list">
                  {results.length ? results.map((item) => <article className="record-row" key={item.id}><div><strong>{memberNameById(item.member_id)} — {eventTitleById(item.event_id)}</strong><small>{item.notes || "بدون توضیحات تکمیلی"}</small></div><span>{item.rank ? `رتبه ${item.rank}` : item.score ?? "ثبت‌شده"}</span></article>) : <p className="empty-cell">نتیجه‌ای ثبت نشده است.</p>}
                </div>
              </section>
            </>
          )}

          <section className="module-section" aria-label="ماژول‌های مدیریتی">
            <div className="section-heading">
              <div><span className="eyebrow">UNIFIED ADMINISTRATION</span><h3>ماژول‌های مدیریتی سامانه</h3></div>
              <span className="status-chip">۱۷ حوزه مصوب</span>
            </div>
            <label className="module-search">
              <span>جست‌وجو در ماژول‌ها</span>
              <input type="search" value={moduleSearch} onChange={(event) => setModuleSearch(event.target.value)} placeholder="نام بخش یا قابلیت موردنظر…" />
              <small>{filteredModules.length.toLocaleString("fa-IR")} بخش قابل نمایش</small>
            </label>
            <div className="module-grid">
              {filteredModules.map((item) => {
                const detail = plannedModules[item.id];
                const roadmap = moduleRoadmap[item.id] ?? ["تعریف نیازمندی", "طراحی دسترسی و داده", "پیاده‌سازی و آزمون"];
                return <article className="module-card" id={item.id} key={item.id}>
                  <div className="module-card-top"><span className="module-symbol">{String(navigation.findIndex((entry) => entry.id === item.id) + 1).padStart(2, "0")}</span><span className="status-chip status-planned">{detail?.status ?? "در حال آماده‌سازی"}</span></div>
                  <h4>{item.title}</h4>
                  <p>{detail?.description ?? "مدیریت اطلاعات و گردش‌کارهای مرتبط در محدوده دسترسی سازمان."}</p>
                  <div className="module-roadmap">
                    <strong>مسیر تکمیل ماژول</strong>
                    <ol>{roadmap.map((step) => <li key={step}>{step}</li>)}</ol>
                  </div>
                  {moduleRoutes[item.id]
                    ? <Link className="button button-quiet" href={moduleRoutes[item.id]}>ورود به بخش</Link>
                    : <Link className="button button-quiet" href={`/modules/${item.id}`}>مشاهده وضعیت توسعه</Link>}
                </article>;
              })}
              {filteredModules.length === 0 && <p className="empty-cell">ماژولی با این عبارت پیدا نشد.</p>}
            </div>
          </section>

          <section className="content-panel" id="organization-context">
            <div className="section-heading"><div><span className="eyebrow">ORGANIZATION CONTEXT</span><h3>ساختار و محدوده سازمانی</h3></div><span className="status-chip status-live">انتخاب سازمان فعال</span></div>
            <p className="module-note">اطلاعات این پنل بر اساس عضویت معتبر حساب و سازمان انتخاب‌شده بارگذاری می‌شود. مدیریت کامل ساختار سازمانی در مرحله توسعه بعدی قرار دارد.</p>
          </section>

          {message && <div className="notice" role="status" aria-live="polite">{message}</div>}
          <footer className="page-footer"><span>METATYA SPORTS MANAGEMENT OS</span><span>سامانه مدیریت هیئت ورزشی استان ایلام</span></footer>
        </main>
      </div>
    </div>
  );
}
