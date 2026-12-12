"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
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
  sport_catalogue_id?: string | null;
  membership_number: string | null;
  category: string | null;
  status: string;
};
type SportEvent = {
  id: string;
  title: string;
  sport_type: string | null;
  sport_catalogue_id?: string | null;
  event_date: string;
  location: string | null;
  status: string;
  is_public?: boolean;
  published_at?: string | null;
};
type SportResult = {
  id: string;
  member_id: string;
  event_id: string;
  score: number | null;
  rank: number | null;
  notes: string | null;
  created_at: string;
  status?: string;
  is_public?: boolean;
  published_at?: string | null;
};
type Payload = {
  error?: string;
  members?: Member[];
  events?: SportEvent[];
  results?: SportResult[];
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

const moduleRoutes: Record<string, string> = { coaches: "/admin/coaches", referees: "/admin/referees", honors: "/honors", "hall-of-fame": "/admin/hall-of-fame", "talent-development": "/talent-development", facilities: "/facilities", reports: "/reports", "global-sites": "/global-sites" };

const plannedModules: Record<string, { description: string; status: string }> = {
  organization: { description: "مدیریت سطوح استانی، شهرستانی، واحدها و محدوده فعالیت هر سازمان.", status: "نیازمند تکمیل" },
  coaches: { description: "پرونده تخصصی مربیان، رشته، سطح و شماره مدرک، وضعیت فعال و سوابق تغییر.", status: "بانک و API عملیاتی در این پیش‌نویس" },
  referees: { description: "بانک اطلاعات داوران، رشته، درجه و شماره کارت، وضعیت فعال و سوابق تغییر.", status: "بانک و API عملیاتی در این پیش‌نویس" },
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
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [results, setResults] = useState<SportResult[]>([]);
  const [editingMemberId, setEditingMemberId] = useState("");
  const [memberChangeReason, setMemberChangeReason] = useState("");
  const [editingEventId, setEditingEventId] = useState("");
  const [eventChangeReason, setEventChangeReason] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [editingResultId, setEditingResultId] = useState("");
  const [resultChangeReason, setResultChangeReason] = useState("");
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

  const canManage = selected?.role === "owner" || selected?.role === "admin";
  const canEditMembers = canManage || selected?.role === "staff";
  const canCreateMembers = canEditMembers;
  const canArchiveMembers = canManage;
  const canEditEvents = canManage;
  const canCreateEvents = canEditEvents || selected?.role === "staff" || selected?.role === "coach";
  const canCreateResults = canEditEvents || selected?.role === "staff" || selected?.role === "coach" || selected?.role === "referee";
  const canEditResults = canManage;
  const canVoidResults = selected?.role === "owner";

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
    const [memberPayload, eventPayload, resultPayload] = await Promise.all([
      apiFetch("/api/sports/members"),
      apiFetch("/api/sports/events"),
      apiFetch("/api/sports/results"),
    ]);
    setMembers(memberPayload.members ?? []);
    setEvents(eventPayload.events ?? []);
    setResults(resultPayload.results ?? []);
  }, [apiFetch]);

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
          if (rows.length === 1) setTenantId(rows[0].tenant_id);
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
    if (selected?.role === "member") router.replace("/portal/athlete");
  }, [selected?.role, router]);

  useEffect(() => {
    if (!tenantId || selected?.role === "member") return;
    let active = true;
    void loadData().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "خطای دریافت اطلاعات");
    });
    return () => { active = false; };
  }, [tenantId, selected?.role, loadData]);

  async function post(path: string, body: unknown) {
    return apiFetch(path, { method: "POST", body: JSON.stringify(body) });
  }

  async function patch(path: string, body: unknown) {
    return apiFetch(path, { method: "PATCH", body: JSON.stringify(body) });
  }

  function askChangeReason(action: string): string | null {
    const reason = window.prompt(`دلیل ${action} را وارد کنید (حداقل ۵ نویسه):`);
    if (reason === null) return null;
    if (reason.trim().length < 5) {
      setMessage("برای ثبت سابقه، دلیل تغییر باید دست‌کم ۵ نویسه باشد.");
      return null;
    }
    return reason.trim();
  }

  function resetMemberForm() {
    setEditingMemberId(""); setMemberChangeReason(""); setMemberName(""); setMemberSportType("");
    setMemberSportCatalogueId(""); setMembershipNumber(""); setCategory("");
  }

  function resetEventForm() {
    setEditingEventId(""); setEventChangeReason(""); setEventTitle(""); setEventDate("");
    setEventLocation(""); setEventSportType(""); setEventSportCatalogueId("");
  }

  function resetResultForm() {
    setEditingResultId(""); setResultChangeReason(""); setResultMember(""); setResultEvent("");
    setResultScore(""); setResultRank(""); setResultNotes("");
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const body = {
        ...(editingMemberId ? { id: editingMemberId, change_reason: memberChangeReason } : {}),
        full_name: memberName, sport_type: memberSportType.trim() || null,
        sport_catalogue_id: memberSportCatalogueId || null,
        membership_number: membershipNumber.trim() || null, category: category.trim() || null,
      };
      if (editingMemberId) await patch("/api/sports/members", body);
      else await post("/api/sports/members", body);
      resetMemberForm(); await loadData();
      setMessage(editingMemberId ? "پرونده عضو با موفقیت ویرایش شد." : "پرونده عضو با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت اطلاعات ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const date = new Date(eventDate);
      if (Number.isNaN(date.getTime())) throw new Error("تاریخ رویداد معتبر نیست.");
      const body = {
        ...(editingEventId ? { id: editingEventId, change_reason: eventChangeReason } : {}),
        title: eventTitle, sport_type: eventSportType.trim() || null,
        sport_catalogue_id: eventSportCatalogueId || null, event_date: date.toISOString(),
        location: eventLocation.trim() || null,
      };
      if (editingEventId) await patch("/api/sports/events", body);
      else await post("/api/sports/events", body);
      resetEventForm(); await loadData();
      setMessage(editingEventId ? "رویداد با موفقیت ویرایش شد." : "رویداد با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت رویداد ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function submitResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const body = {
        ...(editingResultId ? { id: editingResultId, change_reason: resultChangeReason } : {}),
        member_id: resultMember, event_id: resultEvent,
        score: resultScore === "" ? null : Number(resultScore),
        rank: resultRank === "" ? null : Number(resultRank), notes: resultNotes,
      };
      if (editingResultId) await patch("/api/sports/results", body);
      else await post("/api/sports/results", body);
      resetResultForm(); await loadData();
      setMessage(editingResultId ? "نتیجه با موفقیت اصلاح شد." : "نتیجه با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت نتیجه ناموفق بود.");
    } finally { setBusy(false); }
  }

  function editMember(item: Member) {
    setEditingMemberId(item.id); setMemberChangeReason(""); setMemberName(item.full_name);
    setMemberSportType(item.sport_type ?? ""); setMemberSportCatalogueId(item.sport_catalogue_id ?? "");
    setMembershipNumber(item.membership_number ?? ""); setCategory(item.category ?? "");
    document.getElementById("athletes")?.scrollIntoView({ behavior: "smooth" });
  }

  async function toggleMemberArchive(item: Member) {
    const archiving = item.status === "active";
    if (archiving && !window.confirm("پرونده حذف فیزیکی نمی‌شود؛ به حالت بایگانی/غیرفعال می‌رود. ادامه می‌دهید؟")) return;
    const reason = askChangeReason(archiving ? "بایگانی پرونده" : "بازگردانی پرونده");
    if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await patch("/api/sports/members", { id: item.id, status: archiving ? "inactive" : "active", change_reason: reason });
      await loadData(); setMessage(archiving ? "پرونده بایگانی شد؛ سابقه و نتایج باقی ماند." : "پرونده دوباره فعال شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت پرونده ناموفق بود."); }
    finally { setBusy(false); }
  }

  function editEvent(item: SportEvent) {
    setEditingEventId(item.id); setEventChangeReason(""); setEventTitle(item.title);
    const date = new Date(item.event_date);
    setEventDate(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    setEventLocation(item.location ?? ""); setEventSportType(item.sport_type ?? "");
    setEventSportCatalogueId(item.sport_catalogue_id ?? "");
    document.getElementById("events-calendar")?.scrollIntoView({ behavior: "smooth" });
  }

  async function publishEvent(item: SportEvent) {
    const publishing = !item.is_public;
    const reason = askChangeReason(publishing ? "انتشار عمومی رویداد" : "لغو انتشار رویداد");
    if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await patch("/api/sports/events", { id: item.id, action: publishing ? "publish" : "unpublish", change_reason: reason });
      await loadData(); setMessage(publishing ? "رویداد در پورتال عمومی منتشر شد." : "انتشار عمومی رویداد لغو شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر انتشار رویداد ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function cancelEvent(item: SportEvent) {
    if (!window.confirm("رویداد حذف فیزیکی نمی‌شود؛ وضعیت آن لغو و از سایت عمومی خارج می‌شود. ادامه می‌دهید؟")) return;
    const reason = askChangeReason("لغو رویداد"); if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await patch("/api/sports/events", { id: item.id, status: "cancelled", change_reason: reason });
      await loadData(); setMessage("رویداد لغو شد و سابقه آن حفظ شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "لغو رویداد ناموفق بود."); }
    finally { setBusy(false); }
  }

  function editResult(item: SportResult) {
    setEditingResultId(item.id); setResultChangeReason(""); setResultMember(item.member_id); setResultEvent(item.event_id);
    setResultScore(item.score == null ? "" : String(item.score)); setResultRank(item.rank == null ? "" : String(item.rank));
    setResultNotes(item.notes ?? ""); document.getElementById("results")?.scrollIntoView({ behavior: "smooth" });
  }

  async function publishResult(item: SportResult) {
    const publishing = !item.is_public;
    const reason = askChangeReason(publishing ? "انتشار عمومی نتیجه" : "لغو انتشار نتیجه");
    if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await patch("/api/sports/results", { id: item.id, action: publishing ? "publish" : "unpublish", change_reason: reason });
      await loadData(); setMessage(publishing ? "نتیجه در پورتال عمومی منتشر شد." : "انتشار عمومی نتیجه لغو شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر انتشار نتیجه ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function voidResult(item: SportResult) {
    if (!window.confirm("نتیجه حذف فیزیکی نمی‌شود؛ باطل و از نمایش عمومی خارج می‌شود. ادامه می‌دهید؟")) return;
    const reason = askChangeReason("ابطال نتیجه"); if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await patch("/api/sports/results", { id: item.id, status: "voided", change_reason: reason });
      await loadData(); setMessage("نتیجه باطل شد؛ رکورد و سابقه آن حفظ شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ابطال نتیجه ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/");
    router.refresh();
  }

  if (!ready) {
    return <main className="loading-screen"><div className="loading-card">در حال آماده‌سازی پنل مدیریت…</div></main>;
  }
  if (selected?.role === "member") {
    return <main className="loading-screen"><div className="loading-card">در حال انتقال به درگاه ورزشکاران…</div></main>;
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
            <Link href="/" className="button button-quiet">مشاهده وب‌سایت عمومی</Link>
            <Link href="/inquiries" className="button button-quiet">درخواست‌های عمومی</Link>
            <Link href="/publication" className="button button-quiet">مدیریت انتشار</Link>
            <Link href="/announcements" className="button button-quiet">اخبار و اطلاعیه‌ها</Link>
            <Link href="/directory" className="button button-quiet">باشگاه‌ها و مراکز</Link>
            <Link href="/honors" className="button button-quiet">ویترین افتخارات</Link>
            <Link href="/member-access" className="button button-quiet">اتصال حساب ورزشکاران</Link>
            <Link href="/portal/account" className="button button-quiet">پنل شخصی ورزشکار</Link>
            <Link href="/talent-development" className="button button-quiet">داشبورد استعدادیابی</Link>
            <Link href="/football/dashboard" className="button button-quiet">ماژول فوتبال</Link>
            <Link href="/volleyball" className="button button-quiet">ماژول والیبال</Link>
            <Link href="/facilities" className="button button-quiet">رزرو سالن‌ها</Link>
            <Link href="/reports" className="button button-quiet">گزارش‌گیری</Link>
            <Link href="/global-sites" className="button button-quiet">مراجع جهانی ورزش</Link>
            {memberships.length > 1 && (
              <label className="tenant-picker">
                <span>سازمان فعال</span>
                <select value={tenantId} onChange={(event) => {
                  setMembers([]);
                  setEvents([]);
                  setResults([]);
                  setTenantId(event.target.value);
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
                <article className="stat-card"><span>پرونده‌های فعال</span><strong>{members.filter((item) => item.status === "active").length.toLocaleString("fa-IR")}</strong><small>داده‌های فعال در سازمان</small></article>
                <article className="stat-card"><span>رویدادهای جاری</span><strong>{events.filter((item) => item.status !== "cancelled").length.toLocaleString("fa-IR")}</strong><small>رویدادهای لغونشده</small></article>
                <article className="stat-card"><span>نتایج معتبر</span><strong>{results.filter((item) => item.status !== "voided").length.toLocaleString("fa-IR")}</strong><small>سوابق باطل‌نشده</small></article>
                <article className="stat-card stat-card-accent"><span>وضعیت سازمان</span><strong>فعال</strong><small>بر اساس عضویت معتبر حساب</small></article>
              </section>

              <section className="content-panel" id="athletes">
                <div className="section-heading">
                  <div><span className="eyebrow">PEOPLE DIRECTORY</span><h3>بانک اطلاعات ورزشکاران و اعضا</h3></div>
                  <span className="status-chip status-live">اتصال به API موجود</span>
                </div>
                {canCreateMembers && <form className="form-grid" onSubmit={submitMember}>
                  <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={memberName} onChange={(event) => setMemberName(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={memberSportCatalogueId} onChange={(id, name) => { setMemberSportCatalogueId(id); setMemberSportType(name); }} />
                  {!memberSportCatalogueId && <label className="field"><span>رشته یا حوزه فعالیت (متن آزاد)</span><input maxLength={100} value={memberSportType} onChange={(event) => setMemberSportType(event.target.value)} /></label>}
                  <label className="field"><span>شماره عضویت</span><input maxLength={50} value={membershipNumber} onChange={(event) => setMembershipNumber(event.target.value)} /></label>
                  <label className="field"><span>رده یا گروه</span><input maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
                  {editingMemberId && <label className="field field-wide"><span>دلیل ویرایش</span><input required minLength={5} maxLength={500} value={memberChangeReason} onChange={(event) => setMemberChangeReason(event.target.value)} /></label>}
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingMemberId ? "ذخیره ویرایش" : "ثبت پرونده عضو"}</button>{editingMemberId && <button type="button" className="button button-quiet" onClick={resetMemberForm}>انصراف</button>}</div>
                </form>}
                <div className="table-wrap">
                  <table><thead><tr><th>نام</th><th>حوزه فعالیت</th><th>شماره عضویت</th><th>وضعیت</th><th>عملیات</th></tr></thead>
                    <tbody>{members.length ? members.map((item) => <tr key={item.id}><td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{item.membership_number || "—"}</td><td><span className="table-status">{{ active: "فعال", inactive: "بایگانی", suspended: "معلق" }[item.status] ?? item.status}</span></td><td><div className="record-actions">{canEditMembers && <button type="button" className="button button-quiet" onClick={() => editMember(item)}>ویرایش</button>}{canArchiveMembers && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void toggleMemberArchive(item)}>{item.status === "active" ? "حذف / بایگانی" : "بازگردانی"}</button>}</div></td></tr>) : <tr><td colSpan={5} className="empty-cell">هنوز پرونده‌ای ثبت نشده است.</td></tr>}</tbody>
                  </table>
                </div>
              </section>

              <section className="content-panel" id="events-calendar">
                <div className="section-heading">
                  <div><span className="eyebrow">EVENTS & CALENDAR</span><h3>رویدادها و تقویم اجرایی</h3></div>
                  <span className="status-chip status-live">ثبت رویداد فعال</span>
                </div>
                {canCreateEvents && <form className="form-grid" onSubmit={submitEvent}>
                  <label className="field"><span>عنوان رویداد</span><input required minLength={2} maxLength={200} value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} /></label>
                  <SportCatalogueField tenantId={tenantId} value={eventSportCatalogueId} onChange={(id, name) => { setEventSportCatalogueId(id); setEventSportType(name); }} />
                  {!eventSportCatalogueId && <label className="field"><span>رشته یا حوزه رویداد (متن آزاد)</span><input maxLength={100} value={eventSportType} onChange={(event) => setEventSportType(event.target.value)} /></label>}
                  <label className="field"><span>تاریخ و ساعت</span><input type="datetime-local" required value={eventDate} onChange={(event) => setEventDate(event.target.value)} /></label>
                  <label className="field"><span>محل برگزاری</span><input maxLength={200} value={eventLocation} onChange={(event) => setEventLocation(event.target.value)} /></label>
                  {editingEventId && <label className="field field-wide"><span>دلیل ویرایش</span><input required minLength={5} maxLength={500} value={eventChangeReason} onChange={(event) => setEventChangeReason(event.target.value)} /></label>}
                  <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingEventId ? "ذخیره ویرایش" : "ثبت رویداد"}</button>{editingEventId && <button type="button" className="button button-quiet" onClick={resetEventForm}>انصراف</button>}</div>
                </form>}
                <div className="record-list">
                  {events.length ? events.map((item) => <article className="record-row" key={item.id}><div><strong>{item.title}</strong><small>{item.sport_type || "حوزه عمومی"} · {item.is_public ? "منتشرشده" : "پیش‌نویس"} · {{ scheduled: "برنامه‌ریزی‌شده", ongoing: "در حال اجرا", completed: "پایان‌یافته", cancelled: "لغوشده" }[item.status] ?? item.status}</small></div><time>{new Date(item.event_date).toLocaleDateString("fa-IR")}</time><div className="record-actions">{canEditEvents && <button type="button" className="button button-quiet" onClick={() => editEvent(item)}>ویرایش</button>}{canManage && item.status !== "cancelled" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void publishEvent(item)}>{item.is_public ? "لغو انتشار" : "انتشار عمومی"}</button>}{canManage && item.status !== "cancelled" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void cancelEvent(item)}>لغو رویداد</button>}</div></article>) : <p className="empty-cell">رویدادی ثبت نشده است.</p>}
                </div>
                <p className="module-note">فرآیند ثبت‌نام رقابت‌ها، بررسی مدارک و پرداخت هنوز به API مستقل نیاز دارد و در این نسخه فعال اعلام نمی‌شود.</p>
              </section>

              <section className="content-panel" id="results">
                <div className="section-heading">
                  <div><span className="eyebrow">PERFORMANCE RECORDS</span><h3>ثبت و مشاهده نتایج</h3></div>
                  <span className="status-chip status-live">اتصال به API موجود</span>
                </div>
                {members.length === 0 || events.length === 0 ? <p className="empty-cell">برای ثبت نتیجه، ابتدا یک عضو و یک رویداد ثبت کنید.</p> : canCreateResults ? (
                  <form className="form-grid" onSubmit={submitResult}>
                    <label className="field"><span>عضو</span><select required value={resultMember} onChange={(event) => setResultMember(event.target.value)}><option value="">انتخاب عضو</option>{members.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
                    <label className="field"><span>رویداد</span><select required value={resultEvent} onChange={(event) => setResultEvent(event.target.value)}><option value="">انتخاب رویداد</option>{events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                    <label className="field"><span>امتیاز یا رکورد</span><input type="number" step="0.001" value={resultScore} onChange={(event) => setResultScore(event.target.value)} /></label>
                    <label className="field"><span>رتبه</span><input type="number" min="1" step="1" value={resultRank} onChange={(event) => setResultRank(event.target.value)} /></label>
                    <label className="field field-wide"><span>توضیحات</span><input maxLength={2000} value={resultNotes} onChange={(event) => setResultNotes(event.target.value)} /></label>
                    {editingResultId && <label className="field field-wide"><span>دلیل اصلاح</span><input required minLength={5} maxLength={500} value={resultChangeReason} onChange={(event) => setResultChangeReason(event.target.value)} /></label>}
                    <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingResultId ? "ذخیره اصلاح" : "ثبت نتیجه"}</button>{editingResultId && <button type="button" className="button button-quiet" onClick={resetResultForm}>انصراف</button>}</div>
                  </form>
                ) : <p className="empty-cell">نقش حساب شما اجازه ثبت یا اصلاح نتیجه را نمی‌دهد.</p>}
                <div className="record-list">
                  {results.length ? results.map((item) => <article className="record-row" key={item.id}><div><strong>{memberNameById(item.member_id)} — {eventTitleById(item.event_id)}</strong><small>{item.notes || "بدون توضیحات تکمیلی"} · {item.status === "voided" ? "باطل‌شده" : "معتبر"} · {item.is_public ? "منتشرشده" : "پیش‌نویس"}</small></div><span>{item.rank ? `رتبه ${item.rank}` : item.score ?? "ثبت‌شده"}</span><div className="record-actions">{canEditResults && item.status !== "voided" && <button type="button" className="button button-quiet" onClick={() => editResult(item)}>ویرایش</button>}{canManage && item.status !== "voided" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void publishResult(item)}>{item.is_public ? "لغو انتشار" : "انتشار عمومی"}</button>}{canVoidResults && item.status !== "voided" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void voidResult(item)}>ابطال</button>}</div></article>) : <p className="empty-cell">نتیجه‌ای ثبت نشده است.</p>}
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
                  {moduleRoutes[item.id] && <Link className="button button-quiet" href={moduleRoutes[item.id]}>ورود به بخش</Link>}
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
