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
  sport_catalogue_id?: string | null;
  membership_number: string | null;
  county?: string | null;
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
  member_name?: string | null;
  member_photo_url?: string | null;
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
  result_image_url?: string | null;
};
type DashboardTotals = { members: number; events: number; results: number; facilities: number; bookings: number };
type DuplicateCandidate = {
  member_id: string;
  full_name: string;
  sport_type: string | null;
  membership_number: string | null;
  status: string;
  match_reason: "verified_national_id" | "similar_name";
};
type Payload = {
  error?: string;
  duplicateCandidates?: DuplicateCandidate[];
  members?: Member[];
  private_profiles?: Array<{ member_id: string; county: string | null }>;
  events?: SportEvent[];
  results?: SportResult[];
  teams?: SportTeam[];
  lifecycleMigrationPending?: boolean;
  report?: { totals: DashboardTotals };
  member?: { id: string };
  private_profile?: { phone?: string | null; county?: string | null; national_id?: string | null };
  privateProfileSaved?: boolean;
  result?: { id?: string };
  warning?: string;
};

const navigation = [
  { id: "overview", title: "داشبورد مرکزی", group: "مدیریت" },
  { id: "athletes", title: "بانک اطلاعات ورزشکاران", group: "بانک اطلاعات" },
  { id: "results", title: "مدیریت نتایج مسابقات", group: "عملیات" },
  { id: "guardian-consent", title: "مجوز انتشار رسانه‌ای", group: "حریم خصوصی" },
  ...[...SPORTS_MODULES]
    .sort((left, right) => left.navigationOrder - right.navigationOrder)
    .map((entry) => ({ id: entry.key, title: entry.title, group: entry.navigationGroup })),
] as const;

const moduleRoutes = Object.fromEntries(
  SPORTS_MODULES.flatMap((entry) =>
    "routePath" in entry && entry.routePath ? [[entry.key, entry.routePath]] : [],
  ),
) as Record<string, string>;
moduleRoutes["guardian-consent"] = "/admin/guardian-consent";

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
  const [duplicateCandidates, setDuplicateCandidates] = useState<DuplicateCandidate[]>([]);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberSportType, setMemberSportType] = useState("");
  const [memberSportCatalogueId, setMemberSportCatalogueId] = useState("");
  const [eventSportType, setEventSportType] = useState("");
  const [eventSportCatalogueId, setEventSportCatalogueId] = useState("");
  const [membershipNumber, setMembershipNumber] = useState("");
  const [category, setCategory] = useState("");
  const [memberPhone, setMemberPhone] = useState("");
  const [memberCounty, setMemberCounty] = useState("");
  const [memberNationalId, setMemberNationalId] = useState("");
  const [identityDocumentType, setIdentityDocumentType] = useState("national_id");
  const [identityDocumentFile, setIdentityDocumentFile] = useState<File | null>(null);
  const [privateProfileLoaded, setPrivateProfileLoaded] = useState(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventLocation, setEventLocation] = useState("");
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
  const [resultImageFile, setResultImageFile] = useState<File | null>(null);
  const [resultImagePermission, setResultImagePermission] = useState(false);
  const [memberPortraitFile, setMemberPortraitFile] = useState<File | null>(null);
  const [publicProfileConsent, setPublicProfileConsent] = useState(false);
  const [guardianConsentRequired, setGuardianConsentRequired] = useState(false);
  const [guardianConsentConfirmed, setGuardianConsentConfirmed] = useState(false);
  const [publicProfileConsentTouched, setPublicProfileConsentTouched] = useState(false);
  const [message, setMessage] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");
  const dataRequestRef = useRef(0);
  const confirmDistinctPersonRef = useRef(false);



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
  const canManagePrivateProfile = selected?.role === "owner" || selected?.role === "admin";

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
    if (!response.ok) {
      const failure = new Error(payload.error || "درخواست ناموفق بود.") as Error & Payload;
      Object.assign(failure, payload);
      throw failure;
    }
    return payload;
  }, [tenantId, router]);

  const loadData = useCallback(async () => {
    if (!tenantId) return;
    const selectedTenantId = tenantId;
    const requestId = ++dataRequestRef.current;
    const isManager = selected?.role === "owner" || selected?.role === "admin";
    const [memberRequest, eventRequest, resultRequest, teamRequest] = await Promise.allSettled([
      apiFetch(isManager ? "/api/sports/members?include_private_counties=true" : "/api/sports/members"),
      apiFetch("/api/sports/events"),
      apiFetch("/api/sports/results"),
      isManager ? apiFetch("/api/sports/team-assignments") : Promise.resolve({ teams: [] } as Payload),
    ]);
    if (requestId !== dataRequestRef.current || selectedTenantId !== tenantId) return;

    const failures: string[] = [];
    if (memberRequest.status === "fulfilled") {
      const countyByMemberId = new Map((memberRequest.value.private_profiles ?? []).map((profile) => [profile.member_id, profile.county]));
      setMembers((memberRequest.value.members ?? []).map((member) => ({
        ...member,
        ...(isManager ? { county: countyByMemberId.get(member.id) ?? null } : {}),
      })));
    }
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

  async function uploadMemberIdentityDocument(memberId: string) {
    if (!identityDocumentFile) return;
    const form = new FormData();
    form.set("member_id", memberId);
    form.set("document_type", identityDocumentType);
    form.set("file", identityDocumentFile);
    const headers = new Headers({ "x-tenant-id": tenantId });
    const response = await fetch("/api/sports/member-identity-documents", {
      method: "POST", headers, body: form, cache: "no-store",
    });
    const payload = await response.json() as { error?: string };
    if (!response.ok) throw new Error(payload.error || "بارگذاری مدرک هویتی انجام نشد.");
    setIdentityDocumentFile(null);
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
    const confirmDistinctPerson = confirmDistinctPersonRef.current;
    confirmDistinctPersonRef.current = false;
    setBusy(true);
    setMessage("");
    try {
      const created = await post("/api/sports/members", {
        full_name: memberName,
        confirm_distinct_person: confirmDistinctPerson,
        sport_type: memberSportType.trim() || null,
        sport_catalogue_id: memberSportCatalogueId || null,
        category: category.trim() || null,
        ...(canManagePrivateProfile ? {
          phone: memberPhone.trim() || null,
          county: memberCounty.trim() || null,
          national_id: memberNationalId.trim() || null,
        } : {}),
      });
      if (!created.member?.id) throw new Error("پرونده ثبت شد، اما شناسه آن دریافت نشد؛ پیش از ثبت دوباره، فهرست اعضا را بازیابی کنید.");
      const createdMemberId = created.member.id;
      // Keep the new record selected until all supplemental steps succeed; never create a duplicate.
      setEditingMemberId(createdMemberId);
      setPrivateProfileLoaded(true);
      const followUpWarnings: string[] = [];
      if (created.privateProfileSaved === false) {
        followUpWarnings.push(created.warning || "ذخیره اطلاعات تماس و کد ملی کامل نشد.");
      }
      if (canManagePrivateProfile && identityDocumentFile) {
        try {
          await uploadMemberIdentityDocument(createdMemberId);
        } catch (error) {
          followUpWarnings.push(error instanceof Error ? error.message : "بارگذاری مدرک هویتی انجام نشد.");
        }
      }
      await loadData();
      if (followUpWarnings.length) {
        setMessage("پرونده ایجاد شد، اما تکمیل آن باقی مانده است: " + followUpWarnings.join("؛ ") + " همان پرونده در حالت ویرایش باقی ماند؛ دوباره ثبت عضو نکنید.");
        return;
      }
      cancelMemberEdit();
      setDuplicateCandidates([]);
      setMessage("پرونده عضو ثبت شد و برای بررسی هویت در صف انتظار قرار گرفت؛ عضویت پس از تأیید مسئول فعال می‌شود.");
    } catch (error) {
      const duplicatePayload = error && typeof error === "object" ? error as Payload : null;
      if (duplicatePayload?.duplicateCandidates?.length) {
        setDuplicateCandidates(duplicatePayload.duplicateCandidates);
        setMessage("پرونده مشابه پیدا شد. شخص جدید ثبت نشد؛ پرونده موجود را انتخاب کنید یا نقش دیگری به همان شخص اضافه کنید.");
      } else {
        setMessage(error instanceof Error ? error.message : "ثبت اطلاعات ناموفق بود.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function startMemberEdit(item: Member) {
    setEditingMemberId(item.id);
    setMemberPortraitFile(null); setPublicProfileConsent(false); setGuardianConsentRequired(false); setGuardianConsentConfirmed(false); setPublicProfileConsentTouched(false);
    if (canManagePrivateProfile) void loadMemberPublicProfile(item.id);
    setMemberPhone(""); setMemberCounty(""); setMemberNationalId("");
    setIdentityDocumentFile(null);
    setPrivateProfileLoaded(!canManagePrivateProfile);
    setMemberName(item.full_name);
    setMemberSportType(item.sport_type ?? "");
    setMemberSportCatalogueId(item.sport_catalogue_id ?? "");
    setMembershipNumber(item.membership_number ?? "");
    setCategory(item.category ?? "");
    if (canManagePrivateProfile) {
      setMessage("در حال دریافت اطلاعات تماس و هویتی پرونده…");
      try {
        const privateData = await apiFetch("/api/sports/members?private_profile_id=" + encodeURIComponent(item.id));
        setMemberPhone(privateData.private_profile?.phone ?? "");
        setMemberCounty(privateData.private_profile?.county ?? "");
        setMemberNationalId(privateData.private_profile?.national_id ?? "");
        setPrivateProfileLoaded(true);
        setMessage("اطلاعات پرونده بارگذاری شد؛ اصلاحات را ثبت کنید.");
      } catch (error) {
        setPrivateProfileLoaded(false);
        setMessage((error instanceof Error ? error.message : "دریافت اطلاعات خصوصی پرونده ناموفق بود.") + " برای جلوگیری از پاک‌شدن اطلاعات قبلی، ذخیره ویرایش تا بارگذاری موفق اطلاعات خصوصی غیرفعال است.");
      }
    } else {
      setMessage("ویرایش مشخصات عمومی پرونده انتخاب‌شده؛ اطلاعات خصوصی فقط در دسترس مدیر یا مالک سازمان است.");
    }
    document.getElementById("athletes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cancelMemberEdit() {
    setEditingMemberId(null);
    setMemberPortraitFile(null); setPublicProfileConsent(false); setGuardianConsentRequired(false); setGuardianConsentConfirmed(false); setPublicProfileConsentTouched(false);
    setMemberName(""); setMemberSportType(""); setMemberSportCatalogueId("");
    setMembershipNumber(""); setCategory("");
    setMemberPhone(""); setMemberCounty(""); setMemberNationalId("");
    setIdentityDocumentFile(null);
    setPrivateProfileLoaded(false);
  }

  async function saveMemberEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMemberId) return;
    if (canManagePrivateProfile && !privateProfileLoaded) {
      setMessage("ابتدا باید اطلاعات خصوصی پرونده با موفقیت بارگذاری شود.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/members", { method: "PATCH", body: JSON.stringify({
        id: editingMemberId, full_name: memberName, sport_type: memberSportType.trim() || null,
        category: category.trim() || null,
      }) });
      if (canManagePrivateProfile) {
        await apiFetch("/api/sports/members", { method: "PATCH", body: JSON.stringify({
          id: editingMemberId, action: "private_profile",
          phone: memberPhone.trim() || null, county: memberCounty.trim() || null,
          national_id: memberNationalId.trim() || null,
        }) });
        await uploadMemberIdentityDocument(editingMemberId);
      }
      if (memberPortraitFile || publicProfileConsentTouched) await saveMemberPublicProfile(editingMemberId);
      cancelMemberEdit();
      await loadData();
      setMessage("ویرایش پرونده و اطلاعات خصوصی ذخیره شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ویرایش ناموفق بود؛ پرونده در حالت ویرایش باقی ماند تا مرحله ناموفق دوباره انجام شود."); }
    finally { setBusy(false); }
  }

  async function reviewMemberIdentity(item: Member, reviewStatus: "verified" | "needs_info", activate: boolean) {
    const note = window.prompt(
      reviewStatus === "needs_info"
        ? "چه اطلاعاتی برای تکمیل پرونده لازم است؟"
        : activate
          ? "یادداشت نهایی فعال‌سازی پس از تأیید مدارک هویتی و رضایت سرپرست (در صورت نیاز) را وارد کنید:"
          : "یادداشت تأیید هویت و مرجع بررسی مدارک را وارد کنید:",
    );
    if (note === null) return;
    if (note.trim().length < 3) { setMessage("برای ثبت تصمیم، توضیح کوتاه و معتبر لازم است."); return; }
    if (activate && !window.confirm("فقط پس از تأیید مدرک هویتی و رضایت سرپرست (در صورت نیاز) ادامه دهید. وضعیت شهریه مستقل از فعال‌سازی عضویت ثبت می‌شود. ادامه می‌دهید؟")) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/members", { method: "PATCH", body: JSON.stringify({
        id: item.id, action: "identity_review", review_status: reviewStatus, note: note.trim(), activate,
      }) });
      await loadData();
      setMessage(activate
        ? "فعال‌سازی پس از تأیید مدارک هویتی و رضایت سرپرست (در صورت نیاز) انجام شد؛ وضعیت شهریه مستقل است."
        : reviewStatus === "verified"
          ? "هویت عضو تأیید شد؛ وضعیت عضویت همچنان غیرفعال است. اکنون می‌توانید صورتحساب صادر کنید."
          : "درخواست تکمیل اطلاعات ثبت شد؛ وضعیت عضویت تغییر نکرد.");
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
        location: eventLocation.trim() || null,
        is_public: eventIsPublic,
      }) });
      setEventTitle("");
      setEditingEventId(null);
      setEventDate("");
      setEventLocation("");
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
      if (resultImageFile && !resultImagePermission) {
        setMessage("برای تصویر نتیجه، تأیید مجاز بودن استفاده و انتشار آن را فعال کنید.");
        return;
      }
      const savedResult = await apiFetch("/api/sports/results", { method: editingResultId ? "PATCH" : "POST", body: JSON.stringify({ ...(editingResultId ? { id: editingResultId } : {}),
        ...(resultParticipantKind === "team" ? { team_id: resultTeam } : { member_id: resultMember }),
        event_id: resultEvent,
        score: resultScore === "" ? null : Number(resultScore),
        rank: resultRank === "" ? null : Number(resultRank),
        category_label: resultCategoryLabel.trim() || null,
        notes: resultNotes,
        ...(editingResultId ? { change_reason: changeReason?.trim() } : {}),
      }) });
      const savedResultId = savedResult.result?.id ?? editingResultId;
      if (savedResultId) setEditingResultId(savedResultId);
      if (resultImageFile && savedResultId) {
        const imageForm = new FormData();
        imageForm.set("result_id", savedResultId);
        imageForm.set("file", resultImageFile);
        imageForm.set("publication_permission_confirmed", "true");
        const imageResponse = await fetch("/api/sports/results/image", {
          method: "POST", headers: new Headers({ "x-tenant-id": tenantId }), body: imageForm, cache: "no-store",
        });
        const imagePayload = await imageResponse.json() as { error?: string };
        if (!imageResponse.ok) throw new Error(imagePayload.error || "نتیجه ذخیره شد، اما بارگذاری تصویر انجام نشد.");
      }
      setResultImageFile(null);
      setResultImagePermission(false);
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

  async function removeResultImage(resultId: string) {
    if (!window.confirm("تصویر از این نتیجه حذف شود؟ خود نتیجه و سوابق آن حفظ می‌شوند.")) return;
    setBusy(true);
    try {
      await apiFetch("/api/sports/results/image", { method: "DELETE", body: JSON.stringify({ result_id: resultId }) });
      await loadData();
      setMessage("تصویر از نتیجه حذف شد؛ اطلاعات نتیجه حفظ شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "حذف تصویر ناموفق بود.");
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
          {[
            { id: "overview", title: "نمای کلی" },
            { id: "daily-operations", title: "عملیات روزانه" },
            { id: "module-directory", title: "همه ماژول‌ها" },
          ].map((item, index) => (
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
              <summary className="button button-quiet">میان‌برها</summary>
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
                <article className="stat-card"><span>اعضای فعال</span><strong>{stats ? stats.members.toLocaleString("fa-IR") : "—"}</strong><small>فقط وضعیت فعال؛ فهرست پایین همه پرونده‌ها را نمایش می‌دهد.</small></article>
                <article className="stat-card"><span>رویدادهای ثبت‌شده</span><strong>{stats ? stats.events.toLocaleString("fa-IR") : "—"}</strong><small>آمار تجمیعی سازمان فعال</small></article>
                <article className="stat-card"><span>نتایج ثبت‌شده</span><strong>{stats ? stats.results.toLocaleString("fa-IR") : "—"}</strong><small>آمار تجمیعی سازمان فعال</small></article>
                <article className="stat-card stat-card-accent"><span>وضعیت سازمان</span><strong>فعال</strong><small>بر اساس عضویت معتبر حساب</small></article>
              </section>
              {statsError && <p className="module-note" role="status">{statsError}</p>}

              <details className="dashboard-accordion" id="daily-operations">
                <summary><span><strong>عملیات روزانه</strong><small>پرونده اعضا، رویدادها و نتایج مسابقات</small></span><span className="accordion-action">باز کردن بخش‌ها</span></summary>
                <section className="content-panel" id="athletes">
                <div className="section-heading">
                  <div><span className="eyebrow">PEOPLE DIRECTORY</span><h3>بانک اطلاعات ورزشکاران و اعضا</h3></div>
                  <div className="form-actions"><span className="status-chip status-live">اتصال به API موجود</span><Link href="/admin/member-merges" className="button button-quiet">تطبیق و ادغام پرونده‌های تکراری</Link><Link href="/inquiries" className="button button-primary">درخواست‌های عضویت و پرونده‌ها</Link><Link href="/admin/identity-documents" className="button button-quiet">صف کامل مدارک هویتی</Link><Link href="/admin/athlete-submissions" className="button button-quiet">بررسی سوابق ورزشکاران</Link><Link href="/admin/member-record-requests" className="button button-quiet">درخواست‌های اصلاح</Link></div>
                </div>
                {duplicateCandidates.length > 0 && !editingMemberId && <div className="admin-inquiry-section" role="alert">
                  <h4>پرونده‌های مشابه پیدا شدند</h4>
                  <p>تشابه نام به‌تنهایی اثبات هویت نیست. برای ادامه، پرونده موجود را انتخاب کنید؛ ثبت شخص جدید تا بررسی این موارد متوقف شده است.</p>
                  <div className="table-wrap"><table><thead><tr><th>نام</th><th>شناسه عضویت</th><th>نوع تطبیق</th><th>انتخاب</th><th>نقش جدید</th></tr></thead><tbody>
                    {duplicateCandidates.map((candidate) => <tr key={candidate.member_id}>
                      <td>{candidate.full_name}</td><td>{candidate.membership_number ?? "—"}</td>
                      <td>{candidate.match_reason === "verified_national_id" ? "شناسه ملی یکسان" : "نام مشابه"}</td>
                      <td><button type="button" className="button button-quiet" disabled={busy} onClick={() => { setDuplicateCandidates([]); void startMemberEdit({ id: candidate.member_id, full_name: candidate.full_name, sport_type: candidate.sport_type, membership_number: candidate.membership_number, category: null, status: candidate.status }); }}>انتخاب پرونده موجود</button></td>
                      <td><div className="table-actions"><Link className="button button-quiet" href={`/admin/specialists?kind=coach&member_id=${encodeURIComponent(candidate.member_id)}`}>مربی</Link><Link className="button button-quiet" href={`/admin/specialists?kind=referee&member_id=${encodeURIComponent(candidate.member_id)}`}>داور</Link><Link className="button button-quiet" href={`/admin/board?member_id=${encodeURIComponent(candidate.member_id)}`}>هیئت‌رئیسه</Link><Link className="button button-quiet" href={`/admin/athlete-profiles?member_id=${encodeURIComponent(candidate.member_id)}`}>ورزشکار</Link></div></td>
                    </tr>)}
                  </tbody></table></div>
                  {canManagePrivateProfile && duplicateCandidates.every((candidate) => candidate.match_reason === "similar_name") && <div className="form-actions">
                    <button type="button" className="button button-quiet" disabled={busy} onClick={() => {
                      confirmDistinctPersonRef.current = true;
                      document.querySelector<HTMLFormElement>("#member-record-form")?.requestSubmit();
                    }}>پس از بررسی، تأیید می‌کنم شخص جدیدی با نام مشابه است</button>
                  </div>}
                </div>}
                <form id="member-record-form" className="form-grid" onSubmit={editingMemberId ? saveMemberEdit : submitMember}>
                  <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={memberName} onChange={(event) => setMemberName(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={memberSportCatalogueId} onChange={(id, name) => { setMemberSportCatalogueId(id); setMemberSportType(name); }} />
                  {!memberSportCatalogueId && <label className="field"><span>رشته یا حوزه فعالیت (متن آزاد)</span><input maxLength={100} value={memberSportType} onChange={(event) => setMemberSportType(event.target.value)} /></label>}
                  <label className="field"><span>شناسه عضویت (تولید خودکار)</span><input value={membershipNumber || (editingMemberId ? "—" : "پس از ثبت پرونده تولید می‌شود")} readOnly aria-readonly="true" /><small>این شناسه یکتا هنگام ایجاد پرونده توسط سامانه ساخته می‌شود و قابل ورود یا ویرایش دستی نیست.</small></label>
                  <label className="field"><span>رده یا گروه</span><input maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
                  {canManagePrivateProfile && <>
                    <label className="field"><span>تلفن همراه / تماس</span><input type="tel" maxLength={30} autoComplete="tel" value={memberPhone} onChange={(event) => setMemberPhone(event.target.value)} /></label>
                    <label className="field"><span>شهرستان</span><input maxLength={100} value={memberCounty} onChange={(event) => setMemberCounty(event.target.value)} placeholder="نام شهرستان" /></label>
                    <label className="field"><span>کد ملی</span><input inputMode="numeric" autoComplete="off" maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" value={memberNationalId} onChange={(event) => setMemberNationalId(event.target.value)} placeholder="۱۰ رقم" /><small>کد ملی در جدول خصوصی نگهداری می‌شود و فقط برای مدیر یا مالک سازمان قابل مشاهده است.</small></label>
                    <label className="field"><span>نوع مدرک هویتی</span><select value={identityDocumentType} onChange={(event) => setIdentityDocumentType(event.target.value)}><option value="national_id">کارت ملی</option><option value="birth_certificate">شناسنامه</option><option value="guardian_consent">رضایت سرپرست</option><option value="portrait">عکس پرسنلی</option><option value="other">سایر مدارک</option></select></label>
                    <label className="field"><span>بارگذاری مدرک / اصلاح مدارک</span><input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={(event) => setIdentityDocumentFile(event.target.files?.[0] ?? null)} /><small>PDF یا تصویر، حداکثر ۱۰ مگابایت؛ در مخزن خصوصی ذخیره و برای بررسی مدیر ارسال می‌شود.</small></label>
                  </>}
                  {editingMemberId && canManagePrivateProfile && <div className="field field-wide">
                    <strong>تصویر عمومی و رضایت انتشار ورزشکار</strong>
                    <label className="field"><span>تصویر پروفایل (JPG / PNG / WebP، حداکثر ۵ مگابایت)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setMemberPortraitFile(event.target.files?.[0] ?? null)} /></label>
                    <label className="field"><span><input type="checkbox" checked={publicProfileConsent} onChange={(event) => { setPublicProfileConsent(event.target.checked); setPublicProfileConsentTouched(true); }} /> رضایت انتشار نام و تصویر دریافت و بررسی شده است</span></label>
                    <label className="field"><span><input type="checkbox" checked={guardianConsentRequired} onChange={(event) => { setGuardianConsentRequired(event.target.checked); setPublicProfileConsentTouched(true); }} /> این پرونده نیازمند رضایت سرپرست است (زیر ۱۸ سال)</span></label>
                    <label className="field"><span><input type="checkbox" checked={guardianConsentConfirmed} onChange={(event) => { setGuardianConsentConfirmed(event.target.checked); setPublicProfileConsentTouched(true); }} /> رضایت سرپرست دریافت و بررسی شده است</span></label>
                    <small>تا زمان تأیید رضایت لازم، نام و تصویر در نتایج عمومی نمایش داده نمی‌شود. لغو رضایت، انتشار عمومی را متوقف می‌کند و فایل قبلی حذف نمی‌شود.</small>
                  </div>}
                  <div className="form-actions"><button className="button button-primary" disabled={busy || (Boolean(editingMemberId) && canManagePrivateProfile && !privateProfileLoaded)}>{editingMemberId ? "ذخیره ویرایش" : "ثبت پرونده عضو"}</button>{editingMemberId && <button type="button" className="button button-quiet" onClick={cancelMemberEdit} disabled={busy}>انصراف</button>}</div>
                </form>
                <div className="table-wrap">
                  <table><thead><tr><th>نام</th><th>حوزه فعالیت</th><th>نام شهرستان</th><th>شماره عضویت</th><th>وضعیت عضویت</th><th>بررسی هویت</th><th>عملیات</th></tr></thead>
                    <tbody>{members.length ? members.map((item) => <tr key={item.id}><td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{canManagePrivateProfile ? (item.county || "—") : "—"}</td><td>{item.membership_number || "—"}</td><td><span className="table-status">{item.status}</span></td><td><span className="table-status">{({not_started:"بررسی‌نشده",pending:"در انتظار بررسی",verified:"هویت تأییدشده",needs_info:"نیازمند اطلاعات",rejected:"ردشده"} as Record<string,string>)[item.identity_review_status ?? "not_started"]}</span>{item.identity_review_note && <small>{item.identity_review_note}</small>}</td><td><div className="table-actions"><button type="button" className="button button-quiet" onClick={() => startMemberEdit(item)} disabled={busy}>ویرایش</button>{item.identity_review_status !== "verified" && <button type="button" className="button button-primary" onClick={() => void reviewMemberIdentity(item,"verified",false)} disabled={busy}>{item.status === "active" ? "ثبت بررسی هویت" : "تأیید هویت (بدون فعال‌سازی)"}</button>}{item.status !== "active" && item.identity_review_status === "verified" && <button type="button" className="button button-primary" onClick={() => void reviewMemberIdentity(item,"verified",true)} disabled={busy}>فعال‌سازی پس از تأیید هویت</button>}<button type="button" className="button button-quiet" onClick={() => void reviewMemberIdentity(item,"needs_info",false)} disabled={busy || item.status === "active"}>نیازمند اطلاعات</button><button type="button" className="button button-quiet" onClick={() => void archiveMember(item)} disabled={busy || item.status === "inactive"}>بایگانی</button></div></td></tr>) : <tr><td colSpan={7} className="empty-cell">هنوز پرونده‌ای ثبت نشده است.</td></tr>}</tbody>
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
                  <label className="field"><span>محل برگزاری</span><input maxLength={200} value={eventLocation} onChange={(event) => setEventLocation(event.target.value)} placeholder="نام سالن، باشگاه یا شهر" /></label>
                  <label className="field"><span><input type="checkbox" checked={eventIsPublic} onChange={(event) => setEventIsPublic(event.target.checked)} /> نمایش عمومی رویداد</span></label>
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingEventId ? "ذخیره اصلاحات رویداد" : "ثبت رویداد"}</button>{editingEventId && <button type="button" className="button button-quiet" onClick={() => { setEditingEventId(null); setEventTitle(""); setEventDate(""); setEventLocation(""); setEventIsPublic(false); setEventSportType(""); setEventSportCatalogueId(""); }}>انصراف</button>}</div>
                </form>
                <div className="record-list">
                  {events.length ? events.map((item) => <article className="record-row" key={item.id}><div><strong>{item.title}</strong><small>{item.sport_type || "حوزه عمومی"}{item.location ? " · " + item.location : ""}</small></div><time>{formatSportsDate(item.event_date)}</time><small className="status-chip">{item.status === "completed" ? "اتمام‌یافته" : item.status === "cancelled" ? "لغوشده" : item.is_public ? "منتشرشده" : "پیش‌نویس"}</small><button type="button" className="button button-quiet" onClick={() => { setEditingEventId(item.id); setEventTitle(item.title); setEventDate(toSportsDateTimeLocal(item.event_date)); setEventLocation(item.location ?? ""); setEventIsPublic(item.is_public === true); setEventSportType(item.sport_type ?? ""); setEventSportCatalogueId(""); document.getElementById("events-calendar")?.scrollIntoView({behavior:"smooth"}); }}>ویرایش</button>{(selected?.role === "owner" || selected?.role === "admin") && item.status !== "completed" && item.status !== "cancelled" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void (async () => { if (!window.confirm("آیا برگزاری این رویداد پایان یافته است؟")) return; try { await apiFetch("/api/sports/events", {method:"PATCH",body:JSON.stringify({id:item.id,action:"complete"})}); await loadData(); setMessage("رویداد تکمیل‌شده ثبت شد؛ امکان انتشار نتایج آن فراهم است."); } catch(e) { setMessage(e instanceof Error ? e.message : "ثبت اتمام رویداد ناموفق بود."); } })()}>ثبت اتمام رویداد</button>}{item.status !== "cancelled" && item.status !== "completed" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void (async () => { if (!window.confirm("این رویداد لغو شود؟ سوابق حفظ می‌شوند.")) return; try { await apiFetch("/api/sports/events", {method:"PATCH",body:JSON.stringify({id:item.id,action:"cancel"})}); await loadData(); setMessage("رویداد لغو شد؛ سوابق حفظ شدند."); } catch(e) { setMessage(e instanceof Error ? e.message : "لغو رویداد ناموفق بود."); } })()}>لغو رویداد</button>}</article>) : <p className="empty-cell">رویدادی ثبت نشده است.</p>}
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
                      ? <label className="field"><span>تیم</span><select required value={resultTeam} onChange={(event) => setResultTeam(event.target.value)}><option value="">انتخاب تیم فعال</option>{teams.filter((item) => item.status === "active" || item.id === resultTeam).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                      : <label className="field"><span>ورزشکار</span><select required value={resultMember} onChange={(event) => setResultMember(event.target.value)}><option value="">انتخاب ورزشکار</option>{members.filter((item) => item.status === "active" || item.id === resultMember).map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>}
                    <label className="field"><span>مسابقه برگزارشده</span><select required value={resultEvent} onChange={(event) => setResultEvent(event.target.value)}><option value="">انتخاب مسابقه گذشته</option>{[...pastEvents, ...events.filter((item) => item.id === resultEvent && !pastEvents.some((past) => past.id === item.id))].map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                    <label className="field"><span>امتیاز یا رکورد</span><input type="number" step="0.001" value={resultScore} onChange={(event) => setResultScore(event.target.value)} /></label>
                    <label className="field"><span>رتبه</span><input type="number" min="1" step="1" value={resultRank} onChange={(event) => setResultRank(event.target.value)} /></label>
                     <label className="field"><span>رده / ماده مسابقه</span><input maxLength={120} value={resultCategoryLabel} onChange={(event) => setResultCategoryLabel(event.target.value)} placeholder="مثلاً ماده یا رده سنی" /></label>
                    <label className="field"><span>تصویر نتیجه (مدال، سکو یا تصویر مجاز؛ مستقل از عکس پرسنلی)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { setResultImageFile(event.target.files?.[0] ?? null); setResultImagePermission(false); }} /></label>
                    {resultImageFile && <label className="field field-wide"><span><input type="checkbox" checked={resultImagePermission} onChange={(event) => setResultImagePermission(event.target.checked)} /> مجاز بودن انتشار این تصویر را تأیید می‌کنم؛ اگر چهره ورزشکار قابل‌شناسایی است، رضایت خود او یا سرپرستش اخذ شده است.</span></label>}
                    <label className="field field-wide"><span>توضیحات</span><input maxLength={2000} value={resultNotes} onChange={(event) => setResultNotes(event.target.value)} /></label>
                    <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingResultId ? "ذخیره اصلاحات نتیجه" : "ثبت پیش‌نویس نتیجه"}</button>{editingResultId && <button type="button" className="button button-quiet" onClick={() => { setEditingResultId(null); setResultParticipantKind("person"); setResultMember(""); setResultTeam(""); setResultEvent(""); setResultScore(""); setResultRank(""); setResultCategoryLabel(""); setResultNotes(""); setResultImageFile(null); setResultImagePermission(false); }}>انصراف</button>}</div>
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
                          {item.member_photo_url && <img src={item.member_photo_url} alt={item.member_name || "تصویر ورزشکار"} width={44} height={44} style={{ borderRadius: "50%", objectFit: "cover" }} />}
                          <strong>{item.team_name || item.member_name || (item.member_id ? memberNameById(item.member_id) : item.team_id ? teamNameById(item.team_id) : "موضوع نتیجه نامشخص")} — {eventTitleById(item.event_id)}</strong>
                          <small>{item.notes || "بدون توضیحات تکمیلی"} · {statusLabel}</small>
                        </div>
                        <span>{item.medal_type === "gold" ? "مدال طلا" : item.medal_type === "silver" ? "مدال نقره" : item.medal_type === "bronze" ? "مدال برنز" : item.rank ? "رتبه " + item.rank : item.score ?? "ثبت‌شده"}</span>
                        {item.result_image_url && <img src={item.result_image_url} alt="تصویر نتیجه مسابقه" width={76} height={76} style={{ objectFit: "cover", borderRadius: 8 }} />}
                        {isManager && item.result_image_url && item.status !== "voided" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void removeResultImage(item.id)}>حذف تصویر</button>}
                        {isManager && !resultLifecyclePending && <button type="button" className="button button-quiet" disabled={busy || item.status === "voided"} onClick={() => { setEditingResultId(item.id); setResultParticipantKind(item.team_id ? "team" : "person"); setResultTeam(item.team_id ?? ""); setResultMember(item.member_id ?? ""); setResultEvent(item.event_id); setResultScore(item.score == null ? "" : String(item.score)); setResultRank(item.rank == null ? "" : String(item.rank)); setResultCategoryLabel(item.category_label ?? ""); setResultNotes(item.notes ?? ""); setResultImageFile(null); setResultImagePermission(false); document.getElementById("results")?.scrollIntoView({behavior:"smooth"}); }}>ویرایش</button>}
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
              </details>
            </>
          )}

          <details className="dashboard-accordion module-accordion" id="module-directory">
            <summary><span><strong>فهرست ماژول‌های سامانه</strong><small>دسترسی دسته‌بندی‌شده به قابلیت‌های مدیریتی</small></span><span className="accordion-action">نمایش ماژول‌ها</span></summary>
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
          </details>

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
