"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; status: string };
type Profile = {
  id: string; member_id: string; athlete_code: string | null; gender: string | null;
  membership_status: string; created_at: string;
  sports_members: { full_name: string; sport_type: string | null; status: string } | null;
};
type ApiPayload = { error?: string; members?: Member[]; profiles?: Profile[]; profile?: Profile };

export default function AthleteProfilesPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [memberId, setMemberId] = useState("");
  const [athleteCode, setAthleteCode] = useState("");
  const [gender, setGender] = useState("");
  const [membershipStatus, setMembershipStatus] = useState("active");
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const apiFetch = useCallback(async (path: string, init: RequestInit = {}): Promise<ApiPayload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers(init.headers);
    headers.set("x-tenant-id", tenantId);
    if (init.body) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, cache: "no-store" });
    const payload = await response.json() as ApiPayload;
    if (response.status === 401) { router.replace("/login"); throw new Error("نشست شما منقضی شده است."); }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId, router]);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const [memberPayload, profilePayload] = await Promise.all([
      apiFetch("/api/sports/members"),
      apiFetch("/api/sports/athlete-profiles"),
    ]);
    const activeMembers = (memberPayload.members ?? []).filter((item) => item.status === "active");
    setMembers(activeMembers);
    setProfiles(profilePayload.profiles ?? []);
    const requestedMemberId = new URLSearchParams(window.location.search).get("member_id");
    if (requestedMemberId && activeMembers.some((item) => item.id === requestedMemberId)) {
      setMemberId(requestedMemberId);
    }
  }, [apiFetch, tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((item) => item.role === "owner" || item.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای مدیریت نقش ورزشکار، نقش مالک یا مدیر سازمان لازم است.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) { setMembers([]); setProfiles([]); return; }
    let active = true;
    setLoading(true);
    void load().catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  function resetForm() {
    setEditingId(""); setAthleteCode(""); setGender(""); setMembershipStatus("active");
    if (!new URLSearchParams(window.location.search).get("member_id")) setMemberId("");
  }

  function editProfile(profile: Profile) {
    setEditingId(profile.id);
    setMemberId(profile.member_id);
    setAthleteCode(profile.athlete_code ?? "");
    setGender(profile.gender ?? "");
    setMembershipStatus(profile.membership_status);
    setMessage("در حال ویرایش نقش ورزشکار همین پرونده مرجع هستید.");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const body = {
        ...(editingId ? { id: editingId } : { member_id: memberId }),
        athlete_code: athleteCode.trim() || null,
        gender: gender || null,
        membership_status: membershipStatus,
      };
      await apiFetch("/api/sports/athlete-profiles", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      resetForm();
      await load();
      setMessage(editingId ? "نقش ورزشکار ویرایش شد." : "نقش ورزشکار به پرونده مرجع متصل شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ذخیره نقش ورزشکار ناموفق بود."); }
    finally { setBusy(false); }
  }

  const selectedTenant = memberships.find((item) => item.tenant_id === tenantId);

  return (
    <main className="content-area">
      <div className="board-management-shell">
        <header className="section-heading">
          <div><span className="eyebrow">CANONICAL ATHLETE ROLE</span><h1>نقش ورزشکار</h1><p>نقش ورزشکار به پرونده مرجع موجود متصل می‌شود؛ شخص تازه‌ای در بانک اعضا ساخته نمی‌شود.</p></div>
          <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
        </header>

        {memberships.length > 1 && <section className="content-panel">
          <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>
        </section>}
        {selectedTenant && <p className="module-note">سازمان انتخاب‌شده: {selectedTenant.sports_tenants?.name ?? "سازمان فعال"}</p>}

        {loading ? <section className="content-panel"><p>در حال دریافت اطلاعات…</p></section> : tenantId ? <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ATHLETE ROLE ATTACHMENT</span><h2>{editingId ? "ویرایش نقش ورزشکار" : "افزودن نقش ورزشکار به شخص موجود"}</h2></div><span className="status-chip">یک شخص، چند نقش</span></div>
            <p className="module-note">فقط پرونده فعال از بانک مرجع قابل انتخاب است. اطلاعات هویتی و نام از همان پرونده خوانده می‌شود؛ این فرم فقط اطلاعات تخصصی نقش ورزشکار را نگه می‌دارد.</p>
            <form className="form-grid" onSubmit={saveProfile}>
              <label className="field field-wide"><span>پرونده مرجع شخص</span><select required value={memberId} disabled={Boolean(editingId)} onChange={(event) => setMemberId(event.target.value)}><option value="">انتخاب شخص از بانک مرجع</option>{members.map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.sport_type ? " — " + item.sport_type : ""}</option>)}</select></label>
              <label className="field"><span>کد ورزشکار (اختیاری)</span><input maxLength={80} value={athleteCode} onChange={(event) => setAthleteCode(event.target.value)} /></label>
              <label className="field"><span>جنسیت (اختیاری)</span><select value={gender} onChange={(event) => setGender(event.target.value)}><option value="">ثبت نشده</option><option value="female">زن</option><option value="male">مرد</option><option value="unspecified">اعلام‌نشده</option></select></label>
              <label className="field"><span>وضعیت نقش</span><select value={membershipStatus} onChange={(event) => setMembershipStatus(event.target.value)}><option value="active">فعال</option><option value="pending">در انتظار</option><option value="inactive">غیرفعال</option><option value="suspended">تعلیق‌شده</option><option value="expired">منقضی</option></select></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !memberId}>{busy ? "در حال ذخیره…" : editingId ? "ذخیره ویرایش" : "اتصال نقش ورزشکار"}</button>{editingId && <button type="button" className="button button-quiet" disabled={busy} onClick={resetForm}>انصراف از ویرایش</button>}</div>
            </form>
          </section>

          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ATHLETE ROLE DIRECTORY</span><h2>فهرست نقش‌های ورزشکار</h2></div><span className="status-chip">{profiles.length.toLocaleString("fa-IR")} پرونده</span></div>
            <div className="record-list">{profiles.map((profile) => <article className="record-row" key={profile.id}><div><strong>{profile.sports_members?.full_name ?? "پرونده مرجع"}</strong><small>{profile.athlete_code ? "کد: " + profile.athlete_code + " · " : ""}{profile.sports_members?.sport_type ?? "رشته ثبت‌نشده"} · {profile.membership_status === "active" ? "فعال" : profile.membership_status === "pending" ? "در انتظار" : profile.membership_status === "inactive" ? "غیرفعال" : profile.membership_status === "suspended" ? "تعلیق‌شده" : "منقضی"}</small></div><button type="button" className="button button-quiet" disabled={busy} onClick={() => editProfile(profile)}>ویرایش نقش</button></article>)}{profiles.length === 0 && <p className="empty-cell">هنوز نقش ورزشکاری به پرونده‌ای متصل نشده است.</p>}</div>
          </section>
        </> : <section className="content-panel"><p className="empty-cell">{memberships.length ? "سازمان فعال را انتخاب کنید." : "دسترسی مدیریت نقش ورزشکار برای حساب شما تأیید نشد."}</p></section>}
        {message && <div className="notice" role="status" aria-live="polite">{message}</div>}
        <footer className="page-footer"><span>METATYA SPORTS MANAGEMENT OS</span><span>اتصال نقش به بانک مرجع اشخاص</span></footer>
      </div>
    </main>
  );
}
