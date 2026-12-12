"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type Champion = {
  id: string; athlete_name: string; display_title: string; discipline_name: string;
  image_url: string | null; biography: string | null; status: "pending" | "approved";
  medal_type: "gold" | "silver" | "bronze" | null; achievement_date: string;
  consent_status: "pending" | "approved" | "revoked"; minor_subject: boolean; guardian_consent_confirmed: boolean;
};
const medalLabels = { gold: "طلا", silver: "نقره", bronze: "برنز" };

export default function HallOfFameAdminPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [rows, setRows] = useState<Champion[]>([]);
  const [athleteName, setAthleteName] = useState("");
  const [displayTitle, setDisplayTitle] = useState("");
  const [disciplineName, setDisciplineName] = useState("");
  const [achievementDate, setAchievementDate] = useState("");
  const [medalType, setMedalType] = useState<"" | Champion["medal_type"]>("");
  const [biography, setBiography] = useState("");
  const [imagePath, setImagePath] = useState("");
  const [documentPath, setDocumentPath] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [minorSubject, setMinorSubject] = useState(false);
  const [guardianConsentConfirmed, setGuardianConsentConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/hall-of-fame/manage", { headers: { "x-tenant-id": id }, cache: "no-store" });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت پرونده افتخارات ناموفق بود.");
    setRows(payload.champions ?? []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name)").eq("user_id", user.id).eq("status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((item) => item.role === "owner" || item.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای مدیریت تالار افتخارات به نقش مدیر یا مالک سازمان نیاز دارید.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی پنل ناموفق بود.");
      }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    void load(tenantId).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); });
    return () => { active = false; };
  }, [tenantId, load]);

  async function upload(file: File, kind: "image" | "document") {
    const form = new FormData();
    form.set("file", file);
    form.set("kind", kind);
    const response = await fetch("/api/sports/hall-of-fame/upload", {
      method: "POST", headers: { "x-tenant-id": tenantId }, body: form,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "بارگذاری فایل ناموفق بود.");
    return payload.path as string;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/hall-of-fame", {
        method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          athlete_name: athleteName, display_title: displayTitle, discipline_name: disciplineName,
          achievement_date: achievementDate, medal_type: medalType || null,
          biography: biography || null, image_url: imagePath || null, document_url: documentPath || null,
          consent_confirmed: consentConfirmed, minor_subject: minorSubject,
          guardian_consent_confirmed: guardianConsentConfirmed,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت افتخار ناموفق بود.");
      setAthleteName(""); setDisplayTitle(""); setDisciplineName(""); setAchievementDate("");
      setMedalType(""); setBiography(""); setImagePath(""); setDocumentPath("");
      setConsentConfirmed(false); setMinorSubject(false); setGuardianConsentConfirmed(false);
      await load(tenantId);
      setMessage("افتخار ثبت شد و تا زمان تأیید مدیر در سایت عمومی نمایش داده نمی‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت افتخار ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function setStatus(id: string, status: "pending" | "approved") {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/hall-of-fame/" + id, {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت ناموفق بود.");
      await load(tenantId);
      setMessage(status === "approved" ? "افتخار تأیید و برای نمایش عمومی مجاز شد." : "افتخار به وضعیت در انتظار بررسی بازگشت.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود.");
    } finally { setBusy(false); }
  }

  return <main className="admin-inquiries" dir="rtl">
    <header className="admin-inquiries-header">
      <div><span className="public-eyebrow">HALL OF FAME MANAGEMENT</span><h1>مدیریت تالار افتخارات</h1><p>ثبت پرونده قهرمانان، بارگذاری تصویر و مدرک، و کنترل انتشار عمومی.</p></div>
      <div className="hall-admin-links"><Link href="/hall-of-fame" className="button button-quiet">مشاهده سایت عمومی</Link><Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link></div>
    </header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
    {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
    {tenantId && <form className="admin-inquiry-section announcement-editor" onSubmit={submit}>
      <h2>ثبت افتخار جدید</h2>
      <label>نام ورزشکار<input required minLength={2} maxLength={160} value={athleteName} onChange={(event) => setAthleteName(event.target.value)} /></label>
      <label>عنوان نمایشی<input required minLength={2} maxLength={200} value={displayTitle} onChange={(event) => setDisplayTitle(event.target.value)} /></label>
      <label>رشته ورزشی<input required minLength={2} maxLength={120} value={disciplineName} onChange={(event) => setDisciplineName(event.target.value)} /></label>
      <label>تاریخ کسب افتخار<input required type="date" value={achievementDate} onChange={(event) => setAchievementDate(event.target.value)} /></label>
      <label>نوع مدال<select value={medalType ?? ""} onChange={(event) => setMedalType(event.target.value as typeof medalType)}><option value="">بدون مدال مشخص</option><option value="gold">طلا</option><option value="silver">نقره</option><option value="bronze">برنز</option></select></label>
      <label>بیوگرافی کوتاه<textarea rows={3} maxLength={2000} value={biography} onChange={(event) => setBiography(event.target.value)} /></label>
      <label>تصویر قهرمان<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={async (event) => {
        const file = event.target.files?.[0]; if (!file || !tenantId) return;
        try { setImagePath(await upload(file, "image")); setMessage("تصویر بارگذاری شد."); }
        catch (error) { setMessage(error instanceof Error ? error.message : "بارگذاری تصویر ناموفق بود."); }
        finally { event.target.value = ""; }
      }} /></label>
      <label className="field-checkbox"><input type="checkbox" checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)} /> رضایت معتبر برای انتشار عمومی این پرونده دریافت و بررسی شده است.</label>
      <label className="field-checkbox"><input type="checkbox" checked={minorSubject} onChange={(event) => { setMinorSubject(event.target.checked); if (!event.target.checked) setGuardianConsentConfirmed(false); }} /> صاحب پرونده زیر ۱۸ سال است.</label>
      {minorSubject && <label className="field-checkbox"><input type="checkbox" checked={guardianConsentConfirmed} onChange={(event) => setGuardianConsentConfirmed(event.target.checked)} /> رضایت ولی/سرپرست قانونی برای انتشار عمومی دریافت و بررسی شده است.</label>}
      <label>مدرک یا گواهی (PDF یا تصویر)<input type="file" accept="application/pdf,image/jpeg,image/png" onChange={async (event) => {
        const file = event.target.files?.[0]; if (!file || !tenantId) return;
        try { setDocumentPath(await upload(file, "document")); setMessage("مدرک بارگذاری شد."); }
        catch (error) { setMessage(error instanceof Error ? error.message : "بارگذاری مدرک ناموفق بود."); }
        finally { event.target.value = ""; }
      }} /></label>
      <button type="submit" disabled={busy || (minorSubject && !guardianConsentConfirmed)}>{busy ? "در حال ثبت…" : "ذخیره در انتظار تأیید"}</button>
      <small>تأیید مدیر به‌تنهایی کافی نیست: رضایت انتشار باید ثبت شده باشد و برای افراد زیر ۱۸ سال رضایت ولی/سرپرست نیز الزامی است. مدارک در پاسخ عمومی API ارائه نمی‌شوند.</small>
    </form>}
    <section className="admin-inquiry-section">
      <h2>پرونده‌های ثبت‌شده</h2>
      {!tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : rows.length === 0 ? <p>هنوز پرونده‌ای ثبت نشده است یا جدول طراحی‌شده هنوز در دیتابیس فعال نشده است.</p> : rows.map((row) => (
        <article className="admin-inquiry-card" key={row.id}>
          <div className="admin-honor-summary">{row.image_url && <span className="hall-admin-thumb">●</span>}<div><strong>{row.athlete_name} — {row.display_title}</strong><p>{row.discipline_name} · {row.medal_type ? medalLabels[row.medal_type] : "بدون مدال"} · {new Date(row.achievement_date + "T12:00:00").toLocaleDateString("fa-IR")}</p><small>{row.status === "approved" ? "تأییدشده و قابل نمایش عمومی" : "در انتظار تأیید"} · رضایت: {row.consent_status === "approved" ? "تأییدشده" : "ثبت‌نشده"}{row.minor_subject ? ` · رضایت ولی: ${row.guardian_consent_confirmed ? "تأییدشده" : "ثبت‌نشده"}` : ""}</small></div></div>
          <div className="admin-honor-actions"><button type="button" disabled={busy || row.status === "approved" || row.consent_status !== "approved" || (row.minor_subject && !row.guardian_consent_confirmed)} onClick={() => void setStatus(row.id, "approved")}>تأیید و انتشار</button><button type="button" disabled={busy || row.status === "pending"} onClick={() => void setStatus(row.id, "pending")}>بازگشت به انتظار</button></div>
        </article>
      ))}
    </section>
  </main>;
}
