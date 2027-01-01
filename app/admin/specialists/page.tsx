"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Kind = "coach" | "referee";
type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type MemberOption = { id: string; full_name: string; sport_type: string | null; status: string };
type Specialist = {
  id: string;
  member_id: string;
  coach_code?: string | null;
  specialty?: string | null;
  coaching_grade?: string | null;
  certificate_valid_until?: string | null;
  professional_status?: string;
  referee_code?: string | null;
  referee_grade?: string | null;
  permitted_sports?: string[];
  card_valid_until?: string | null;
  activity_status?: string;
  created_at: string;
  sports_members: { full_name: string; sport_type: string | null } | null;
};

const statusLabels: Record<string, string> = {
  pending: "در انتظار بررسی", active: "فعال", inactive: "غیرفعال",
  suspended: "تعلیق‌شده", expired: "منقضی",
};

export default function SpecialistsPage() {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("coach");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [rows, setRows] = useState<Specialist[]>([]);
  const [memberOptions, setMemberOptions] = useState<MemberOption[]>([]);
  const [memberOptionsLoaded, setMemberOptionsLoaded] = useState(false);
  const [memberOptionsLoading, setMemberOptionsLoading] = useState(false);
  const [memberId, setMemberId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [fullName, setFullName] = useState("");
  const [sportType, setSportType] = useState("");
  const [code, setCode] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [grade, setGrade] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [permittedSports, setPermittedSports] = useState("");
  const [status, setStatus] = useState("active");
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async (id: string, selectedKind: Kind) => {
    if (!id) return;
    const response = await fetch("/api/sports/specialists?kind=" + selectedKind, {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت بانک اطلاعات ناموفق بود.");
    setRows(payload.specialists ?? []);
  }, [router]);

  const loadMemberOptions = useCallback(async () => {
    if (!tenantId || memberOptionsLoaded || memberOptionsLoading) return;
    setMemberOptionsLoading(true);
    try {
      const response = await fetch("/api/sports/members", {
        headers: { "x-tenant-id": tenantId },
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "دریافت پرونده‌های هویتی ناموفق بود.");
      setMemberOptions(payload.members ?? []);
      setMemberOptionsLoaded(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "دریافت پرونده‌های هویتی ناموفق بود.");
    } finally {
      setMemberOptionsLoading(false);
    }
  }, [tenantId, memberOptionsLoaded, memberOptionsLoading]);

  useEffect(() => {
    const queryKind = new URLSearchParams(window.location.search).get("kind");
    if (queryKind === "coach" || queryKind === "referee") setKind(queryKind);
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
        const managers = ((data ?? []) as unknown as Membership[])
          .filter((item) => item.role === "owner" || item.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای مدیریت بانک اطلاعات، عضویت فعال مدیر یا مالک لازم است.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) { setRows([]); return; }
    let active = true;
    setLoading(true);
    setRows([]);
    void load(tenantId, kind)
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, kind, load]);


  useEffect(() => {
    setMemberOptions([]);
    setMemberOptionsLoaded(false);
    setMemberOptionsLoading(false);
  }, [tenantId]);

  function resetForm() {
    setEditingId(null); setMemberId(""); setFullName(""); setSportType(""); setCode(""); setSpecialty("");
    setGrade(""); setValidUntil(""); setPermittedSports(""); setStatus("active");
  }
  function editSpecialist(item: Specialist) {
    setEditingId(item.id); setFullName(item.sports_members?.full_name ?? "");
    setSportType(item.sports_members?.sport_type ?? "");
    setCode((kind === "coach" ? item.coach_code : item.referee_code) ?? "");
    setSpecialty(item.specialty ?? "");
    setGrade((kind === "coach" ? item.coaching_grade : item.referee_grade) ?? "");
    setValidUntil((kind === "coach" ? item.certificate_valid_until : item.card_valid_until) ?? "");
    setPermittedSports((item.permitted_sports ?? []).join("، "));
    setStatus((kind === "coach" ? item.professional_status : item.activity_status) ?? "active");
    setMessage("پرونده برای ویرایش بارگذاری شد.");
  }
  async function archiveSpecialist(item: Specialist) {
    const name = item.sports_members?.full_name ?? "این پرونده";
    if (!window.confirm("پرونده «" + name + "» غیرفعال شود؟ سوابق حفظ می‌شوند.")) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/sports/specialists", {method:"PATCH",headers:{"Content-Type":"application/json","x-tenant-id":tenantId},body:JSON.stringify({id:item.id,kind,action:"archive"})});
      const payload=await response.json();
      if(!response.ok) throw new Error(payload.error || "غیرفعال‌سازی ناموفق بود.");
      if(editingId===item.id) resetForm();
      await load(tenantId,kind); setMessage("پرونده غیرفعال شد و سوابق حفظ شدند.");
    } catch(error) { setMessage(error instanceof Error ? error.message : "عملیات ناموفق بود."); }
    finally { setSaving(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/sports/specialists", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          kind, member_id: editingId ? null : (memberId || null), full_name: fullName, sport_type: sportType, code, specialty, grade,
          valid_until: validUntil || null,
          permitted_sports: permittedSports.split(/[،,]/).map((value) => value.trim()).filter(Boolean),
          status,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت پرونده ناموفق بود.");
      resetForm();
      await load(tenantId, kind);
      setMessage(editingId ? "اصلاحات پرونده ذخیره شد." : "پرونده با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت پرونده ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  const isCoach = kind === "coach";
  return (
    <main className="admin-inquiries specialists-page" dir="rtl">
      <header className="admin-inquiries-header">
        <div>
          <span className="public-eyebrow">SPORTS SPECIALIST DIRECTORY</span>
          <h1>بانک اطلاعات مربیان و داوران</h1>
          <p>پرونده‌های تخصصی در محدوده سازمان فعال، با حفظ سوابق و کنترل دسترسی.</p>
        </div>
        <div className="public-portal-admin-actions">
          <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
        </div>
      </header>

      <div className="specialist-tabs" role="tablist" aria-label="نوع بانک اطلاعات">
        <button type="button" className={isCoach ? "button button-primary" : "button button-quiet"}
          onClick={() => { resetForm(); setKind("coach"); window.history.replaceState(null, "", "/admin/specialists?kind=coach"); }}>
          بانک مربیان
        </button>
        <button type="button" className={!isCoach ? "button button-primary" : "button button-quiet"}
          onClick={() => { resetForm(); setKind("referee"); window.history.replaceState(null, "", "/admin/specialists?kind=referee"); }}>
          بانک داوران
        </button>
      </div>

      {memberships.length > 1 && (
        <label className="field inquiry-tenant">
          <span>سازمان فعال</span>
          <select value={tenantId} onChange={(event) => { resetForm(); setTenantId(event.target.value); }}>
            <option value="">انتخاب سازمان</option>
            {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
          </select>
        </label>
      )}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}

      {tenantId && (
        <section className="admin-inquiry-section">
          <h2>{editingId ? "ویرایش پرونده" : isCoach ? "ثبت پرونده مربی" : "ثبت پرونده داور"}</h2>
          <form className="form-grid" onSubmit={submit}>
            {!editingId && <label className="field field-wide"><span>اتصال به پرونده هویتی موجود (برای جلوگیری از ثبت شخص تکراری)</span><select value={memberId} onFocus={() => { void loadMemberOptions(); }} onChange={(event) => {
              const selected = memberOptions.find((item) => item.id === event.target.value);
              setMemberId(event.target.value);
              if (selected) { setFullName(selected.full_name); setSportType(selected.sport_type ?? ""); }
              else { setFullName(""); setSportType(""); }
            }}><option value="">{memberOptionsLoading ? "در حال دریافت فهرست اعضا…" : memberOptionsLoaded ? "ثبت شخص جدید / انتخاب نشده" : "برای اتصال به پرونده موجود، فهرست اعضا را باز کنید"}</option>{memberOptions.map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.sport_type ? " · " + item.sport_type : ""}</option>)}</select><small>اگر شخص قبلاً در بانک اعضا ثبت شده، او را انتخاب کنید تا نقش جدید به همان پرونده متصل شود.</small></label>}
            <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={fullName} disabled={Boolean(memberId)} onChange={(event) => setFullName(event.target.value)} /></label>
            <label className="field"><span>رشته یا حوزه فعالیت</span><input maxLength={100} value={sportType} onChange={(event) => setSportType(event.target.value)} /></label>
            <label className="field"><span>کد پرونده</span><input maxLength={50} value={code} onChange={(event) => setCode(event.target.value)} /></label>
            {isCoach && <label className="field"><span>تخصص مربی</span><input maxLength={120} value={specialty} onChange={(event) => setSpecialty(event.target.value)} /></label>}
            <label className="field"><span>{isCoach ? "درجه مربیگری" : "درجه داوری"}</span><input maxLength={60} value={grade} onChange={(event) => setGrade(event.target.value)} /></label>
            {!isCoach && <label className="field field-wide"><span>رشته‌های مجاز (با ویرگول جدا کنید)</span><input maxLength={1000} value={permittedSports} onChange={(event) => setPermittedSports(event.target.value)} /></label>}
            <label className="field"><span>اعتبار مدرک تا</span><input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>
            <label className="field"><span>وضعیت پرونده</span><select value={status} onChange={(event) => setStatus(event.target.value)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <div className="form-actions"><button className="button button-primary" disabled={saving || !tenantId}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره اصلاحات" : "ثبت پرونده"}</button>{editingId && <button type="button" className="button button-quiet" disabled={saving} onClick={resetForm}>انصراف از ویرایش</button>}</div>
          </form>
        </section>
      )}

      <section className="admin-inquiry-section">
        <h2>{isCoach ? "فهرست مربیان" : "فهرست داوران"}</h2>
        {!tenantId ? <p className="public-feed-muted">برای نمایش اطلاعات، سازمان فعال را انتخاب کنید.</p> : loading ? <p className="public-feed-muted">در حال دریافت اطلاعات…</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>نام</th><th>رشته</th><th>کد پرونده</th><th>{isCoach ? "تخصص / درجه" : "درجه داوری"}</th><th>اعتبار</th><th>وضعیت</th><th>عملیات</th></tr></thead>
              <tbody>
                {rows.length ? rows.map((item) => {
                  const rowStatus = isCoach ? item.professional_status : item.activity_status;
                  const expiry = isCoach ? item.certificate_valid_until : item.card_valid_until;
                  return <tr key={item.id}>
                    <td>{item.sports_members?.full_name ?? "—"}</td>
                    <td>{item.sports_members?.sport_type ?? "—"}</td>
                    <td>{(isCoach ? item.coach_code : item.referee_code) ?? "—"}</td>
                    <td>{isCoach ? [item.specialty, item.coaching_grade].filter(Boolean).join(" / ") || "—" : item.referee_grade ?? "—"}</td>
                    <td>{expiry ? new Date(expiry + "T00:00:00").toLocaleDateString("fa-IR") : "—"}</td>
                    <td><span className="table-status">{statusLabels[rowStatus ?? ""] ?? rowStatus ?? "—"}</span></td>
                    <td><div className="table-actions"><button type="button" className="button button-quiet" disabled={saving} onClick={() => editSpecialist(item)}>ویرایش</button><button type="button" className="button button-quiet" disabled={saving || rowStatus === "inactive"} onClick={() => void archiveSpecialist(item)}>غیرفعال‌سازی</button></div></td>
                  </tr>;
                }) : <tr><td colSpan={7} className="empty-cell">پرونده‌ای برای نمایش ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
