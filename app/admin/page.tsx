"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";
import { SPORTS_MODULES } from "@/lib/platform/module-registry";
import { formatSportsDate, fromSportsDateTimeLocal, toSportsDateTimeLocal } from "@/lib/sports/date-time";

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
  identity_review_status?: "not_started" | "pending" | "verified" | "needs_info" | "rejected";
  identity_review_note?: string | null;
  identity_reviewed_at?: string | null;
  membership_activated_at?: string | null;
};
type SportEvent = {
  id: string;
  title: string;
  sport_type: string | null;
  event_date: string;
  location: string | null;
  status: string;
  is_public?: boolean;
};
type SportTeam = { id: string; name: string; sport_catalogue_id: string; status: string };
type SportResult = {
  id: string;
  member_id: string | null;
  team_id?: string | null;
  team_name?: string | null;
  medal_type?: "gold" | "silver" | "bronze" | null;
  event_id: string;
  score: number | null;
  rank: number | null;
  category_label?: string | null;
  notes: string | null;
  created_at: string;
  is_public?: boolean;
  published_at?: string | null;
  status?: "active" | "voided";
  void_reason?: string | null;
  approval_status?: "pending" | "approved" | "rejected";
  reviewed_at?: string | null;
  review_reason?: string | null;
};
type DashboardTotals = { members: number; events: number; results: number; facilities: number; bookings: number };
type Payload = {
  error?: string;
  members?: Member[];
  events?: SportEvent[];
  results?: SportResult[];
  teams?: SportTeam[];
  lifecycleMigrationPending?: boolean;
  report?: { totals: DashboardTotals };
};

const navigation = [
  { id: "overview", title: "داشبورد مرکزی", group: "مدیریت" },
  { id: "athletes", title: "بانک اطلاعات ورزشکاران", group: "بانک اطلاعات" },
  { id: "results", title: "مدیریت نتایج مسابقات", group: "عملیات" },
  ...[...SPORTS_MODULES]
    .sort((left, right) => left.navigationOrder - right.navigationOrder)
    .map((entry) => ({ id: entry.key, title: entry.title, group: entry.navigationGroup })),
] as const;

const moduleRoutes = Object.fromEntries(
  SPORTS_MODULES.flatMap((entry) =>
    "routePath" in entry && entry.routePath ? [[entry.key, entry.routePath]] : [],
  ),
) as Record<string, string>;

const plannedModules = Object.fromEntries(
  SPORTS_MODULES.map((entry) => [entry.key, { description: entry.description, status: entry.statusLabel }]),
) as Record<string, { description: string; status: string }>;

const moduleRoadmap = Object.fromEntries(
  SPORTS_MODULES.map((entry) => [entry.key, [...entry.roadmap]]),
) as Record<string, string[]>;



export default function DashboardPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeUserId, setActiveUserId] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [results, setResults] = useState<SportResult[]>([]);
  const [teams, setTeams] = useState<SportTeam[]>([]);
  const [resultLifecyclePending, setResultLifecyclePending] = useState(false);
  const [stats, setStats] = useState<DashboardTotals | null>(null);
  const [statsError, setStatsError] = useState("");
  const [memberName, setMemberName] = useState("");
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberSportType, setMemberSportType] = useState("");
  const [memberSportCatalogueId, setMemberSportCatalogueId] = useState("");
  const [eventSportType, setEventSportType] = useState("");
  const [eventSportCatalogueId, setEventSportCatalogueId] = useState("");
  const [membershipNumber, setMembershipNumber] = useState("");
  const [category, setCategory] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const [eventDate, setEventDate] = useState("");
  const [eventIsPublic, setEventIsPublic] = useState(false);
  const [resultParticipantKind, setResultParticipantKind] = useState<"person" | "team">("person");
  const [resultMember, setResultMember] = useState("");
  const [resultTeam, setResultTeam] = useState("");
  const [resultEvent, setResultEvent] = useState("");
  const [resultScore, setResultScore] = useState("");
  const [resultRank, setResultRank] = useState("");
  const [resultNotes, setResultNotes] = useState("");
  const [resultCategoryLabel, setResultCategoryLabel] = useState("");
  const [memberPortraitFile, setMemberPortraitFile] = useState<File | null>(null);
  const [publicProfileConsent, setPublicProfileConsent] = useState(false);
  const [guardianConsentRequired, setGuardianConsentRequired] = useState(false);
  const [guardianConsentConfirmed, setGuardianConsentConfirmed] = useState(false);
  const [publicProfileConsentTouched, setPublicProfileConsentTouched] = useState(false);
  const [message, setMessage] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");
  const dataRequestRef = useRef(0);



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

  const loadData = useCallback(async () => {
    if (!tenantId) return;
    const selectedTenantId = tenantId;
    const requestId = ++dataRequestRef.current;
    const isManager = selected?.role === "owner" || selected?.role === "admin";
    const [memberRequest, eventRequest, resultRequest, teamRequest] = await Promise.allSettled([
      apiFetch("/api/sports/members"),
      apiFetch("/api/sports/events"),
      apiFetch("/api/sports/results"),
      isManager ? apiFetch("/api/sports/team-assignments") : Promise.resolve({ teams: [] } as Payload),
    ]);
    if (requestId !== dataRequestRef.current || selectedTenantId !== tenantId) return;

    const failures: string[] = [];
    if (memberRequest.status === "fulfilled") setMembers(memberRequest.value.members ?? []);
    else failures.push("دریافت اعضا ناموفق بود: " + (memberRequest.reason instanceof Error ? memberRequest.reason.message : "خطای نامشخص"));
    if (eventRequest.status === "fulfilled") setEvents(eventRequest.value.events ?? []);
    else failures.push("دریافت رویدادها ناموفق بود: " + (eventRequest.reason instanceof Error ? eventRequest.reason.message : "خطای نامشخص"));
    if (resultRequest.status === "fulfilled") {
      setResults(resultRequest.value.results ?? []);
      setResultLifecyclePending(resultRequest.value.lifecycleMigrationPending === true);
    } else failures.push("دریافت نتایج ناموفق بود: " + (resultRequest.reason instanceof Error ? resultRequest.reason.message : "خطای نامشخص"));
    if (teamRequest.status === "fulfilled") setTeams(teamRequest.value.teams ?? []);
    else if (isManager) failures.push("دریافت تیم‌ها ناموفق بود: " + (teamRequest.reason instanceof Error ? teamRequest.reason.message : "خطای نامشخص"));
    if (failures.length) setMessage(failures.join("؛ "));
  }, [apiFetch, tenantId, selected]);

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
            setTenantId(rememberedMembership.tenant_id);
          } else if (lastTenantId) {
            try {
              window.localStorage.removeItem("metatya:sports-os:last-tenant:" + user.id);
            } catch {
              // Ignore unavailable browser storage.
            }
          }
          if (!rememberedMembership && rows.length === 1) setTenantId(rows[0].tenant_id);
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
    setResultParticipantKind("person");
    setResultMember("");
    setResultTeam("");
    setResultEvent("");
    setEditingResultId(null);
    if (!tenantId) {
      dataRequestRef.current += 1;
      setMembers([]);
      setEvents([]);
      setResults([]);
      setTeams([]);
      setResultParticipantKind("person");
      setResultMember("");
      setResultTeam("");
      return;
    }
    let active = true;
    void loadData().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "خطای دریافت اطلاعات");
    });
    return () => {
      active = false;
      dataRequestRef.current += 1;
    };
  }, [tenantId, loadData]);

  async function post(path: string, body: unknown) {
    return apiFetch(path, { method: "POST", body: JSON.stringify(body) });
  }

  async function loadMemberPublicProfile(memberId: string) {
    try {
      const response = await fetch("/api/sports/member-public-profile?member_id=" + encodeURIComponent(memberId), {
        headers: new Headers({ "x-tenant-id": tenantId }), cache: "no-store",
      });
      const payload = await response.json() as { profile?: { consent_status?: string; is_public?: boolean; guardian_consent_required?: boolean; guardian_consent_confirmed?: boolean } | null; error?: string };
      if (!response.ok) throw new Error(payload.error || "وضعیت رضایت در دسترس نیست.");
      setPublicProfileConsent(payload.profile?.consent_status === "approved" && payload.profile?.is_public === true);
      setGuardianConsentRequired(payload.profile?.guardian_consent_required === true);
      setGuardianConsentConfirmed(payload.profile?.guardian_consent_confirmed === true);
    } catch {
      setPublicProfileConsent(false); setGuardianConsentRequired(false); setGuardianConsentConfirmed(false);
    }
    setPublicProfileConsentTouched(false);
  }

  async function saveMemberPublicProfile(memberId: string) {
    const form = new FormData();
    form.set("member_id", memberId);
    form.set("consent_confirmed", publicProfileConsent ? "true" : "false");
    form.set("guardian_consent_required", guardianConsentRequired ? "true" : "false");
    form.set("guardian_consent_confirmed", guardianConsentConfirmed ? "true" : "false");
    if (memberPortraitFile) form.set("file", memberPortraitFile);
    const response = await fetch("/api/sports/member-public-profile", { method: "POST", headers: new Headers({ "x-tenant-id": tenantId }), body: form, cache: "no-store" });
    const payload = await response.json() as { error?: string; message?: string };
    if (!response.ok) throw new Error(payload.error || "ثبت تصویر و رضایت انتشار ناموفق بود.");
    setMemberPortraitFile(null); setPublicProfileConsentTouched(false);
    setMessage(payload.message || "وضعیت تصویر و رضایت ثبت شد.");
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

  function startMemberEdit(item: Member) {
    setEditingMemberId(item.id);
    setMemberPortraitFile(null); setPublicProfileConsent(false); setGuardianConsentRequired(false); setGuardianConsentConfirmed(false); setPublicProfileConsentTouched(false);
    if ((selected?.role === "owner" || selected?.role === "admin")) void loadMemberPublicProfile(item.id);
    setMemberName(item.full_name);
    setMemberSportType(item.sport_type ?? "");
    setMemberSportCatalogueId("");
    setMembershipNumber(item.membership_number ?? "");
    setCategory(item.category ?? "");
    setMessage("ویرایش پرونده انتخاب‌شده؛ پس از ذخیره، اطلاعات قبلی جایگزین می‌شود.");
    document.getElementById("athletes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cancelMemberEdit() {
    setEditingMemberId(null);
    setMemberPortraitFile(null); setPublicProfileConsent(false); setGuardianConsentRequired(false); setGuardianConsentConfirmed(false); setPublicProfileConsentTouched(false);
    setMemberName(""); setMemberSportType(""); setMemberSportCatalogueId("");
    setMembershipNumber(""); setCategory("");
  }

  async function saveMemberEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMemberId) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/members", { method: "PATCH", body: JSON.stringify({
        id: editingMemberId, full_name: memberName, sport_type: memberSportType.trim() || null,
        category: category.trim() || null,
      }) });
      if (memberPortraitFile || publicProfileConsentTouched) await saveMemberPublicProfile(editingMemberId);
      cancelMemberEdit();
      await loadData();
      setMessage("ویرایش پرونده با موفقیت ذخیره شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ویرایش ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function reviewMemberIdentity(item: Member, reviewStatus: "verified" | "needs_info", activate: boolean) {
    const note = window.prompt(activate
      ? "پس از بررسی هویت و مدارک خارج از سامانه، توضیح یا مرجع بررسی را ثبت کنید:"
      : "چه اطلاعاتی برای تکمیل پرونده لازم است؟");
    if (note === null) return;
    if (note.trim().length < 3) { setMessage("برای ثبت تصمیم، توضیح کوتاه و معتبر لازم است."); return; }
    if (activate && !window.confirm("تأیید می‌کنید هویت و مدارک بررسی شده و صورتحساب عضویت نیز با رسید معتبر پرداخت‌شده ثبت شده است؟ بدون پرداخت تأییدشده، سامانه فعال‌سازی را رد می‌کند.")) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/members", { method: "PATCH", body: JSON.stringify({
        id: item.id, action: "identity_review", review_status: reviewStatus, note: note.trim(), activate,
      }) });
      await loadData();
      setMessage(activate ? "بررسی هویت ثبت شد؛ فعال‌سازی فقط در صورت وجود پرداخت تأییدشده انجام می‌شود." : "درخواست تکمیل اطلاعات ثبت شد؛ وضعیت عضویت تغییر نکرد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت بررسی هویت ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function archiveMember(item: Member) {
    if (!window.confirm("پرونده «" + item.full_name + "» بایگانی شود؟ اطلاعات و سوابق حذف نمی‌شوند.")) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/members?id=" + encodeURIComponent(item.id), { method: "DELETE" });
      if (editingMemberId === item.id) cancelMemberEdit();
      await loadData();
      setMessage("پرونده بایگانی شد؛ سوابق و نتایج حفظ شده‌اند.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "بایگانی ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const date = fromSportsDateTimeLocal(eventDate);
      if (!date) throw new Error("تاریخ رویداد معتبر نیست.");
      await apiFetch("/api/sports/events", { method: editingEventId ? "PATCH" : "POST", body: JSON.stringify({ ...(editingEventId ? { id: editingEventId } : {}),
        title: eventTitle,
        sport_type: eventSportType.trim() || null,
        sport_catalogue_id: eventSportCatalogueId || null,
        event_date: date,
        is_public: eventIsPublic,
      }) });
      setEventTitle("");
      setEditingEventId(null);
      setEventDate("");
      setEventIsPublic(false);
      setEventSportType("");
      setEventSportCatalogueId("");
      await loadData();
      setMessage(editingEventId ? "اصلاحات رویداد ذخیره شد." : "رویداد با موفقیت ثبت شد.");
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
      const changeReason = editingResultId
        ? window.prompt("دلیل اصلاح نتیجه را وارد کنید (حداقل ۵ نویسه):")
        : null;
      if (editingResultId && (!changeReason || changeReason.trim().length < 5)) {
        setMessage("اصلاح لغو شد؛ برای ذخیره تغییرات دلیل معتبر لازم است.");
        return;
      }
      await apiFetch("/api/sports/results", { method: editingResultId ? "PATCH" : "POST", body: JSON.stringify({ ...(editingResultId ? { id: editingResultId } : {}),
        ...(resultParticipantKind === "team" ? { team_id: resultTeam } : { member_id: resultMember }),
        event_id: resultEvent,
        score: resultScore === "" ? null : Number(resultScore),
        rank: resultRank === "" ? null : Number(resultRank),
        category_label: resultCategoryLabel.trim() || null,
        notes: resultNotes,
        ...(editingResultId ? { change_reason: changeReason?.trim() } : {}),
      }) });
      setEditingResultId(null);
      setResultParticipantKind("person");
      setResultMember("");
      setResultTeam("");
      setResultEvent("");
      setResultScore("");
      setResultRank(""); setResultCategoryLabel("");
      setResultNotes("");
      await loadData();
      setMessage(editingResultId ? "اصلاحات نتیجه ذخیره شد." : "پیش‌نویس نتیجه با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function changeResultWorkflow(item: SportResult, action: "approve" | "reject" | "publish" | "unpublish" | "void") {
    const labels = {
      approve: "تأیید نتیجه",
      reject: "رد نتیجه",
      publish: "انتشار عمومی نتیجه",
      unpublish: "لغو انتشار نتیجه",
      void: "ابطال نتیجه",
    } as const;
    if (!window.confirm(labels[action] + " برای «" + (item.team_name || (item.member_id ? memberNameById(item.member_id) : "تیم")) + "» انجام شود؟")) return;
    const reason = window.prompt("دلیل این تصمیم را وارد کنید (حداقل ۵ نویسه):");
    if (!reason || reason.trim().length < 5) {
      setMessage("عملیات لغو شد؛ ثبت دلیل معتبر الزامی است.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await apiFetch("/api/sports/results", {
        method: "PATCH",
        body: JSON.stringify({ id: item.id, action, change_reason: reason.trim() }),
      });
      await loadData();
      setMessage(labels[action] + " با موفقیت ثبت شد؛ تاریخچه تغییرات نگهداری شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت نتیجه ناموفق بود.");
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

  const memberNameById = (id: string) => members.find((item) => item.id === id)?.full_name ?? "پرونده عضو";
  const teamNameById = (id: string) => teams.find((item) => item.id === id)?.name ?? "تیم";
  const eventTitleById = (id: string) => events.find((item) => item.id === id)?.title ?? "مسابقه";
  const isTenantManager = selected?.role === "owner" || selected?.role === "admin";
  const pastEvents = events.filter((item) => Date.parse(item.event_date) <= Date.now());

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <Link href="/admin" className="brand-lockup">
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
            <Link href="/portal" className="button button-quiet">مشاهده وب‌سایت عمومی</Link>
            <details className="topbar-menu">
              <summary className="button button-quiet">دسترسی‌های مدیریتی</summary>
              <nav className="topbar-menu-panel" aria-label="دسترسی‌های مدیریتی">
                <Link href="/inquiries" className="button button-quiet">درخواست‌های عمومی</Link>
                <Link href="/publication" className="button button-quiet">مدیریت انتشار</Link>
                <Link href="/announcements" className="button button-quiet">اخبار و اطلاعیه‌ها</Link>
                <Link href="/directory" className="button button-quiet">باشگاه‌ها و مراکز</Link>
                <Link href="/honors" className="button button-quiet">مدیریت افتخارات و تالار افتخارات</Link>
                <Link href="/admin/board" className="button button-quiet">مدیریت هیئت‌رئیسه</Link>
                <Link href="/admin#results" className="button button-quiet">مدیریت نتایج مسابقات</Link>
                <Link href="/admin/gallery" className="button button-quiet">مدیریت گالری تصاویر مسابقات</Link>
                <Link href="/admin/public-contact" className="button button-quiet">مدیریت اطلاعات تماس هیئت</Link>
                <Link href="/admin#athletes" className="button button-quiet">بانک اطلاعات ورزشکاران</Link>
                <Link href="/admin/specialists?kind=coach" className="button button-quiet">بانک اطلاعات مربیان</Link>
                <Link href="/admin/specialists?kind=referee" className="button button-quiet">بانک اطلاعات داوران</Link>
                <Link href="/member-access" className="button button-quiet">اتصال حساب ورزشکاران</Link>
                <Link href="/membership-renewals" className="button button-quiet">مدیریت تمدید عضویت</Link>
                <Link href="/training" className="button button-quiet">برنامه تمرین و حضور و غیاب</Link>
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
                  setEditingMemberId(null);
                  setEditingEventId(null);
                  setEditingResultId(null);
                  setMemberName("");
                  setMemberSportType("");
                  setMemberSportCatalogueId("");
                  setMembershipNumber("");
                  setCategory("");
                  setEventTitle("");
                  setEventDate("");
                  setEventSportType("");
                  setEventSportCatalogueId("");
                  setResultMember("");
                  setResultEvent("");
                  setResultScore("");
                  setResultRank("");
                  setResultNotes("");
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
                  <div className="form-actions"><span className="status-chip status-live">اتصال به API موجود</span><Link href="/admin/identity-documents" className="button button-quiet">بررسی مدارک هویتی</Link><Link href="/admin/athlete-submissions" className="button button-quiet">بررسی سوابق ورزشکاران</Link><Link href="/admin/member-record-requests" className="button button-quiet">درخواست‌های اصلاح</Link></div>
                </div>
                <form className="form-grid" onSubmit={editingMemberId ? saveMemberEdit : submitMember}>
                  <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={memberName} onChange={(event) => setMemberName(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={memberSportCatalogueId} onChange={(id, name) => { setMemberSportCatalogueId(id); setMemberSportType(name); }} />
                  {!memberSportCatalogueId && <label className="field"><span>رشته یا حوزه فعالیت (متن آزاد)</span><input maxLength={100} value={memberSportType} onChange={(event) => setMemberSportType(event.target.value)} /></label>}
                  <label className="field"><span>شناسه عضویت (تولید خودکار)</span><input value={membershipNumber || (editingMemberId ? "—" : "پس از ثبت پرونده تولید می‌شود")} readOnly aria-readonly="true" /><small>این شناسه یکتا هنگام ایجاد پرونده توسط سامانه ساخته می‌شود و قابل ورود یا ویرایش دستی نیست.</small></label>
                  <label className="field"><span>رده یا گروه</span><input maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
                  {editingMemberId && (selected?.role === "owner" || selected?.role === "admin") && <div className="field field-wide">
                    <strong>تصویر عمومی و رضایت انتشار ورزشکار</strong>
                    <label className="field"><span>تصویر پروفایل (JPG / PNG / WebP، حداکثر ۵ مگابایت)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setMemberPortraitFile(event.target.files?.[0] ?? null)} /></label>
                    <label className="field"><span><input type="checkbox" checked={publicProfileConsent} onChange={(event) => { setPublicProfileConsent(event.target.checked); setPublicProfileConsentTouched(true); }} /> رضایت انتشار نام و تصویر دریافت و بررسی شده است</span></label>
                    <label className="field"><span><input type="checkbox" checked={guardianConsentRequired} onChange={(event) => { setGuardianConsentRequired(event.target.checked); setPublicProfileConsentTouched(true); }} /> این پرونده نیازمند رضایت سرپرست است (زیر ۱۸ سال)</span></label>
                    <label className="field"><span><input type="checkbox" checked={guardianConsentConfirmed} onChange={(event) => { setGuardianConsentConfirmed(event.target.checked); setPublicProfileConsentTouched(true); }} /> رضایت سرپرست دریافت و بررسی شده است</span></label>
                    <small>تا زمان تأیید رضایت لازم، نام و تصویر در نتایج عمومی نمایش داده نمی‌شود. لغو رضایت، انتشار عمومی را متوقف می‌کند و فایل قبلی حذف نمی‌شود.</small>
                  </div>}
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingMemberId ? "ذخیره ویرایش" : "ثبت پرونده عضو"}</button>{editingMemberId && <button type="button" className="button button-quiet" onClick={cancelMemberEdit} disabled={busy}>انصراف</button>}</div>
                </form>
                <div className="table-wrap">
                  <table><thead><tr><th>نام</th><th>حوزه فعالیت</th><th>شماره عضویت</th><th>وضعیت عضویت</th><th>بررسی هویت</th><th>عملیات</th></tr></thead>
                    <tbody>{members.length ? members.map((item) => <tr key={item.id}><td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{item.membership_number || "—"}</td><td><span className="table-status">{item.status}</span></td><td><span className="table-status">{({not_started:"بررسی‌نشده",pending:"در انتظار بررسی",verified:"هویت تأییدشده",needs_info:"نیازمند اطلاعات",rejected:"ردشده"} as Record<string,string>)[item.identity_review_status ?? "not_started"]}</span>{item.identity_review_note && <small>{item.identity_review_note}</small>}</td><td><div className="table-actions"><button type="button" className="button button-quiet" onClick={() => startMemberEdit(item)} disabled={busy}>ویرایش</button>{item.status !== "active" && <button type="button" className="button button-primary" onClick={() => void reviewMemberIdentity(item,"verified",true)} disabled={busy}>تأیید هویت و فعال‌سازی پس از پرداخت</button>}<button type="button" className="button button-quiet" onClick={() => void reviewMemberIdentity(item,"needs_info",false)} disabled={busy || item.status === "active"}>نیازمند اطلاعات</button><button type="button" className="button button-quiet" onClick={() => void archiveMember(item)} disabled={busy || item.status === "inactive"}>بایگانی</button></div></td></tr>) : <tr><td colSpan={6} className="empty-cell">هنوز پرونده‌ای ثبت نشده است.</td></tr>}</tbody>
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
                  <label className="field"><span><input type="checkbox" checked={eventIsPublic} onChange={(event) => setEventIsPublic(event.target.checked)} /> نمایش عمومی رویداد</span></label>
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingEventId ? "ذخیره اصلاحات رویداد" : "ثبت رویداد"}</button>{editingEventId && <button type="button" className="button button-quiet" onClick={() => { setEditingEventId(null); setEventTitle(""); setEventDate(""); setEventIsPublic(false); setEventSportType(""); setEventSportCatalogueId(""); }}>انصراف</button>}</div>
                </form>
                <div className="record-list">
                  {events.length ? events.map((item) => <article className="record-row" key={item.id}><div><strong>{item.title}</strong><small>{item.sport_type || "حوزه عمومی"}</small></div><time>{formatSportsDate(item.event_date)}</time><button type="button" className="button button-quiet" onClick={() => { setEditingEventId(item.id); setEventTitle(item.title); setEventDate(toSportsDateTimeLocal(item.event_date)); setEventIsPublic(item.is_public === true); setEventSportType(item.sport_type ?? ""); setEventSportCatalogueId(""); document.getElementById("events-calendar")?.scrollIntoView({behavior:"smooth"}); }}>ویرایش</button>{(selected?.role === "owner" || selected?.role === "admin") && item.status !== "completed" && item.status !== "cancelled" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void (async () => { if (!window.confirm("آیا برگزاری این رویداد پایان یافته است؟")) return; try { await apiFetch("/api/sports/events", {method:"PATCH",body:JSON.stringify({id:item.id,action:"complete"})}); await loadData(); setMessage("رویداد تکمیل‌شده ثبت شد؛ امکان انتشار نتایج آن فراهم است."); } catch(e) { setMessage(e instanceof Error ? e.message : "ثبت اتمام رویداد ناموفق بود."); } })()}>ثبت اتمام رویداد</button>}{item.status !== "cancelled" && item.status !== "completed" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void (async () => { if (!window.confirm("این رویداد لغو شود؟ سوابق حفظ می‌شوند.")) return; try { await apiFetch("/api/sports/events", {method:"PATCH",body:JSON.stringify({id:item.id,action:"cancel"})}); await loadData(); setMessage("رویداد لغو شد؛ سوابق حفظ شدند."); } catch(e) { setMessage(e instanceof Error ? e.message : "لغو رویداد ناموفق بود."); } })()}>لغو رویداد</button>}</article>) : <p className="empty-cell">رویدادی ثبت نشده است.</p>}
                </div>
                <div className="form-actions"><Link className="button button-primary" href="/admin/competitions">مدیریت کامل مسابقات و بررسی درخواست‌های ثبت‌نام</Link></div>
              </section>

              <section className="content-panel" id="results">
                <div className="section-heading">
                  <div><span className="eyebrow">PERFORMANCE RECORDS</span><h3>ثبت و مشاهده نتایج</h3></div>
                  <span className="status-chip status-live">اتصال به API موجود</span>
                </div>
                <p className="module-note">
                  {results.length.toLocaleString("fa-IR")} نتیجه از API دریافت شده است.
                  {stats && stats.results !== results.length ? " شمارش گزارش و فهرست نتایج یکسان نیست؛ داده‌ها بدون تغییر نگه داشته شده‌اند." : ""}
                  {" "}ثبت جدید فقط برای مسابقات با تاریخ گذشته و به‌صورت پیش‌نویس در انتظار تأیید انجام می‌شود.
                  {resultLifecyclePending && " گردش تأیید و انتشار هنوز در این محیط نصب نشده است؛ عملیات مدیریتی تا اجرای مهاجرت غیرفعال است."}
                </p>
                {(!members.some((item) => item.status === "active") && (!isTenantManager || !teams.some((item) => item.status === "active"))) || pastEvents.length === 0 ? <p className="empty-cell">برای ثبت نتیجه، پرونده ورزشکار یا تیم فعال و مسابقه‌ای با تاریخ گذشته در سازمان لازم است.</p> : (
                  <form className="form-grid" onSubmit={submitResult}>
                    {isTenantManager && <label className="field"><span>نوع نتیجه</span><select value={resultParticipantKind} onChange={(event) => { setResultParticipantKind(event.target.value as "person" | "team"); setResultMember(""); setResultTeam(""); }}><option value="person">انفرادی</option><option value="team">تیمی</option></select></label>}
                    {resultParticipantKind === "team" && isTenantManager
                      ? <label className="field"><span>تیم</span><select required value={resultTeam} onChange={(event) => setResultTeam(event.target.value)}><option value="">انتخاب تیم فعال</option>{teams.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                      : <label className="field"><span>ورزشکار</span><select required value={resultMember} onChange={(event) => setResultMember(event.target.value)}><option value="">انتخاب ورزشکار</option>{members.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>}
                    <label className="field"><span>مسابقه برگزارشده</span><select required value={resultEvent} onChange={(event) => setResultEvent(event.target.value)}><option value="">انتخاب مسابقه گذشته</option>{pastEvents.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                    <label className="field"><span>امتیاز یا رکورد</span><input type="number" step="0.001" value={resultScore} onChange={(event) => setResultScore(event.target.value)} /></label>
                    <label className="field"><span>رتبه</span><input type="number" min="1" step="1" value={resultRank} onChange={(event) => setResultRank(event.target.value)} /></label>
                     <label className="field"><span>رده / ماده مسابقه</span><input maxLength="120" value={resultCategoryLabel} onChange={(event) => setResultCategoryLabel(event.target.value)} placeholder="مثلاً ماده یا رده سنی" /></label>
                    <label className="field field-wide"><span>توضیحات</span><input maxLength={2000} value={resultNotes} onChange={(event) => setResultNotes(event.target.value)} /></label>
                    <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingResultId ? "ذخیره اصلاحات نتیجه" : "ثبت پیش‌نویس نتیجه"}</button>{editingResultId && <button type="button" className="button button-quiet" onClick={() => { setEditingResultId(null); setResultParticipantKind("person"); setResultMember(""); setResultTeam(""); setResultEvent(""); setResultScore(""); setResultRank(""); setResultNotes(""); }}>انصراف</button>}</div>
                  </form>
                )}
                <div className="record-list">
                  {results.length ? results.map((item) => {
                    const isManager = selected?.role === "owner" || selected?.role === "admin";
                    const statusLabel = item.status === "voided"
                      ? "باطل‌شده"
                      : item.is_public
                        ? "منتشرشده"
                        : item.approval_status === "approved"
                          ? "تأییدشده؛ آماده انتشار"
                          : item.approval_status === "rejected"
                            ? "ردشده؛ نیازمند اصلاح"
                            : "در انتظار تأیید";
                    return (
                      <article className="record-row" key={item.id}>
                        <div>
                          <strong>{item.team_name || (item.member_id ? memberNameById(item.member_id) : item.team_id ? teamNameById(item.team_id) : "موضوع نتیجه نامشخص")} — {eventTitleById(item.event_id)}</strong>
                          <small>{item.notes || "بدون توضیحات تکمیلی"} · {statusLabel}</small>
                        </div>
                        <span>{item.medal_type === "gold" ? "مدال طلا" : item.medal_type === "silver" ? "مدال نقره" : item.medal_type === "bronze" ? "مدال برنز" : item.rank ? "رتبه " + item.rank : item.score ?? "ثبت‌شده"}</span>
                        {isManager && !resultLifecyclePending && <button type="button" className="button button-quiet" disabled={busy || item.status === "voided" || item.is_public === true} onClick={() => { setEditingResultId(item.id); setResultParticipantKind(item.team_id ? "team" : "person"); setResultTeam(item.team_id ?? ""); setResultMember(item.member_id ?? ""); setResultEvent(item.event_id); setResultScore(item.score == null ? "" : String(item.score)); setResultRank(item.rank == null ? "" : String(item.rank)); setResultCategoryLabel(item.category_label ?? ""); setResultNotes(item.notes ?? ""); document.getElementById("results")?.scrollIntoView({behavior:"smooth"}); }}>ویرایش</button>}
                        {isManager && !resultLifecyclePending && item.status !== "voided" && (
                          <div className="table-actions">
                            {!item.is_public && item.approval_status === "pending" && <>
                              <button type="button" className="button button-quiet" disabled={busy} onClick={() => void changeResultWorkflow(item, "approve")}>تأیید</button>
                              <button type="button" className="button button-quiet" disabled={busy} onClick={() => void changeResultWorkflow(item, "reject")}>رد</button>
                            </>}
                            {!item.is_public && item.approval_status === "approved" && <button type="button" className="button button-primary" disabled={busy} onClick={() => void changeResultWorkflow(item, "publish")}>انتشار عمومی</button>}
                            {item.is_public && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void changeResultWorkflow(item, "unpublish")}>لغو انتشار</button>}
                            {!item.is_public && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void changeResultWorkflow(item, "void")}>ابطال</button>}
                          </div>
                        )}
                      </article>
                    );
                  }) : <p className="empty-cell">نتیجه‌ای ثبت نشده است.</p>}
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
                  <div className="module-card-top"><span className="module-symbol">{String(navigation.findIndex((entry) => entry.id === item.id) + 1).padStart(2, "0")}</span><span className={`status-chip ${detail?.status === "فعال" ? "status-active" : "status-planned"}`}>{detail?.status ?? "در حال آماده‌سازی"}</span></div>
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
