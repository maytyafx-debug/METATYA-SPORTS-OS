"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import FacilityCalendarManager from "./calendar-manager";
import { formatSportsDateTime, fromSportsDateTimeLocal } from "@/lib/sports/date-time";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type Facility = { id: string; name: string; facility_type: string; capacity: number | null; status: string; is_public: boolean; public_booking_enabled: boolean };
type PublicInquiry = { id: string; applicant_name: string; contact_phone: string; contact_email: string | null; requested_starts_at: string; requested_ends_at: string; attendee_count: number | null; purpose: string | null; status: string; review_note: string | null; sports_facilities?: { name: string } };
type Booking = { id: string; facility_id: string; title: string; starts_at: string; ends_at: string; status: string; decision_note: string | null; sports_facilities?: { name: string } };
const managerRoles = new Set(["owner", "admin", "staff"]);

export default function FacilitiesPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [publicInquiries, setPublicInquiries] = useState<PublicInquiry[]>([]);
  const [publishNew, setPublishNew] = useState(false);
  const [enablePublicRequests, setEnablePublicRequests] = useState(false);
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("");
  const [facilityId, setFacilityId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const role = memberships.find(m => m.tenant_id === tenantId)?.role ?? "";
  const selected = memberships.find(m => m.tenant_id === tenantId);

  async function request(path: string, method = "GET", body?: unknown) {
    const response = await fetch(path, {
      method, cache: "no-store",
      headers: { "x-tenant-id": tenantId, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); throw new Error("برای ادامه وارد حساب شوید."); }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }

  async function load() {
    if (!tenantId) return;
    const [f, b, q] = await Promise.all([request("/api/sports/facilities"), request("/api/sports/facility-bookings"), managerRoles.has(role) ? request("/api/sports/public-facility-inquiries") : Promise.resolve({ inquiries: [] })]);
    setFacilities(f.facilities ?? []);
    setBookings(b.bookings ?? []);
    setPublicInquiries(q.inquiries ?? []);
    if (!facilityId && f.facilities?.length) setFacilityId(f.facilities[0].id);
  }

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const { data, error } = await supabase.from("sports_tenant_memberships")
        .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
        .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
      if (error) { if (active) setMessage("دریافت عضویت سازمانی ناموفق بود."); return; }
      const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.sports_tenants?.slug === "ilam-shooting");
      if (active) { setMemberships(rows); if (rows.length === 1) setTenantId(rows[0].tenant_id); if (!rows.length) setMessage("این حساب عضویت فعالی در هیئت تیراندازی استان ایلام ندارد."); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => { setFacilities([]); setBookings([]); setPublicInquiries([]); setFacilityId(""); setTitle(""); setStartsAt(""); setEndsAt(""); if (!tenantId) return; void load().catch(e => setMessage(e.message)); }, [tenantId]);

  async function submitFacility(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try { await request("/api/sports/facilities", "POST", { name, capacity: capacity || null, is_public: publishNew, public_booking_enabled: publishNew && enablePublicRequests });
      setName(""); setCapacity(""); setPublishNew(false); setEnablePublicRequests(false); await load(); setMessage("سالن با موفقیت ثبت شد.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "ثبت سالن ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function submitBooking(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const startsAtIso = fromSportsDateTimeLocal(startsAt);
      const endsAtIso = fromSportsDateTimeLocal(endsAt);
      if (!startsAtIso || !endsAtIso) throw new Error("بازه زمانی رزرو معتبر نیست.");
      await request("/api/sports/facility-bookings", "POST", {
        facility_id: facilityId, title,
        starts_at: startsAtIso, ends_at: endsAtIso,
      });
      setTitle(""); setStartsAt(""); setEndsAt(""); await load();
      setMessage("درخواست رزرو ثبت شد و پس از بررسی مسئول مربوطه تعیین تکلیف می‌شود.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "ثبت رزرو ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function togglePublication(facility: Facility) {
    setBusy(true); setMessage("");
    try {
      await request("/api/sports/facilities", "PATCH", { id: facility.id, is_public: !facility.is_public, public_booking_enabled: !facility.is_public && facility.public_booking_enabled });
      await load(); setMessage("تنظیمات انتشار عمومی به‌روزرسانی شد.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "تغییر انتشار ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function togglePublicRequests(facility: Facility) {
    if (!facility.is_public) return;
    setBusy(true); setMessage("");
    try {
      await request("/api/sports/facilities", "PATCH", { id: facility.id, is_public: true, public_booking_enabled: !facility.public_booking_enabled });
      await load(); setMessage("وضعیت دریافت درخواست عمومی تغییر کرد.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "تغییر تنظیمات درخواست ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function decidePublicInquiry(id: string, status: "accepted_for_followup" | "needs_info" | "rejected") {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/sports/public-facility-inquiries", "PATCH", { id, status });
      await load(); setMessage(result.message || "وضعیت درخواست عمومی تغییر کرد.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "بررسی درخواست عمومی ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function decide(id: string, status: "approved" | "rejected") {
    setBusy(true); setMessage("");
    try { await request("/api/sports/facility-bookings", "PATCH", { id, status }); await load(); setMessage("وضعیت درخواست به‌روزرسانی شد."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "تغییر وضعیت انجام نشد."); }
    finally { setBusy(false); }
  }

  return <main className="content-area" style={{ maxWidth: 1100, margin: "0 auto", padding: 24 }}>
    <header className="section-heading"><div><span className="eyebrow">FACILITY OPERATIONS</span><h1>مدیریت سالن‌ها و رزرو</h1><p>ثبت اماکن، درخواست رزرو و بررسی تداخل زمان‌بندی</p></div><Link className="button button-quiet" href="/staff">بازگشت به پنل کارکنان</Link></header>
    {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={e => setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m => <option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name ?? m.tenant_id}</option>)}</select></label>}
    {selected && <p className="module-note">سازمان فعال: {selected.sports_tenants?.name} — نقش: {role}</p>}
    {tenantId && <>
      {managerRoles.has(role) && <section className="content-panel"><h2>ثبت سالن یا مجموعه</h2><form className="form-grid" onSubmit={submitFacility}>
        <label className="field"><span>نام سالن</span><input required minLength={2} maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="field"><span>ظرفیت (نفر)</span><input type="number" min="1" step="1" value={capacity} onChange={e => setCapacity(e.target.value)} /></label>
        <label className="field"><span><input type="checkbox" checked={publishNew} onChange={e => { setPublishNew(e.target.checked); if (!e.target.checked) setEnablePublicRequests(false); }} /> انتشار در درگاه عمومی</span></label>
        <label className="field"><span><input type="checkbox" checked={enablePublicRequests} disabled={!publishNew} onChange={e => setEnablePublicRequests(e.target.checked)} /> فعال‌سازی دریافت درخواست رزرو عمومی</span></label>
        <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت سالن</button></div>
      </form></section>}
      <section className="content-panel"><h2>انتشار اماکن در درگاه عمومی</h2>
        <p className="module-note">انتشار برای هر مکان به‌صورت مستقل و با پیش‌فرض خاموش است. فعال‌سازی درخواست عمومی فقط یک درخواست غیرقطعی ایجاد می‌کند.</p>
        <div className="table-wrap"><table><thead><tr><th>مکان</th><th>نمایش عمومی</th><th>دریافت درخواست</th><th>اقدام</th></tr></thead><tbody>
          {facilities.map(f => <tr key={f.id}><td>{f.name}</td><td>{f.is_public ? "منتشرشده" : "خصوصی"}</td><td>{f.public_booking_enabled ? "فعال" : "غیرفعال"}</td><td><button className="button button-quiet" disabled={busy} onClick={() => void togglePublication(f)}>{f.is_public ? "خصوصی‌سازی" : "انتشار عمومی"}</button> <button className="button button-quiet" disabled={busy || !f.is_public} onClick={() => void togglePublicRequests(f)}>{f.public_booking_enabled ? "غیرفعال‌سازی درخواست" : "فعال‌سازی درخواست"}</button></td></tr>)}
          {!facilities.length && <tr><td colSpan={4} className="empty-cell">مکانی ثبت نشده است.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="content-panel"><h2>صف درخواست‌های رزرو عمومی</h2>
        <p className="module-note">پذیرش این درخواست‌ها به معنی رزرو قطعی نیست؛ پس از پذیرش برای پیگیری، رزرو باید در بخش درخواست رزرو داخلی ثبت و تأیید شود.</p>
        <div className="table-wrap"><table><thead><tr><th>درخواست‌دهنده</th><th>مکان</th><th>تماس</th><th>بازه درخواستی</th><th>وضعیت</th><th>اقدام</th></tr></thead><tbody>
          {publicInquiries.map(q => <tr key={q.id}><td>{q.applicant_name}</td><td>{q.sports_facilities?.name ?? "مکان"}</td><td>{q.contact_phone}{q.contact_email ? " · " + q.contact_email : ""}</td><td>{formatSportsDateTime(q.requested_starts_at)} تا {formatSportsDateTime(q.requested_ends_at)}</td><td>{q.status}</td><td>{q.status === "pending" ? <><button className="button button-primary" disabled={busy} onClick={() => void decidePublicInquiry(q.id,"accepted_for_followup")}>پذیرش برای پیگیری</button> <button className="button button-quiet" disabled={busy} onClick={() => void decidePublicInquiry(q.id,"needs_info")}>اطلاعات تکمیلی</button> <button className="button button-quiet" disabled={busy} onClick={() => void decidePublicInquiry(q.id,"rejected")}>رد</button></> : "بررسی‌شده"}</td></tr>)}
          {!publicInquiries.length && <tr><td colSpan={6} className="empty-cell">درخواست عمومی جدیدی ثبت نشده است.</td></tr>}
        </tbody></table></div>
      </section>
      {managerRoles.has(role) && <FacilityCalendarManager tenantId={tenantId} facilities={facilities.filter(f => f.status === "active").map(f => ({ id: f.id, name: f.name }))} />}
      <section className="content-panel"><h2>درخواست رزرو</h2>
        {facilities.length === 0 ? <p className="empty-cell">هنوز سالن فعالی ثبت نشده است.</p> : <form className="form-grid" onSubmit={submitBooking}>
          <label className="field"><span>سالن</span><select required value={facilityId} onChange={e => setFacilityId(e.target.value)}>{facilities.filter(f => f.status === "active").map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <label className="field"><span>عنوان برنامه</span><input required minLength={2} maxLength={180} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="field"><span>شروع</span><input type="datetime-local" required value={startsAt} onChange={e => setStartsAt(e.target.value)} /></label>
          <label className="field"><span>پایان</span><input type="datetime-local" required value={endsAt} onChange={e => setEndsAt(e.target.value)} /></label>
          <div className="form-actions"><button className="button button-primary" disabled={busy}>ارسال درخواست رزرو</button></div>
        </form>}
      </section>
      <section className="content-panel"><h2>درخواست‌ها و وضعیت رزرو</h2><div className="table-wrap"><table><thead><tr><th>سالن</th><th>برنامه</th><th>شروع</th><th>پایان</th><th>وضعیت</th>{managerRoles.has(role) && <th>اقدام</th>}</tr></thead><tbody>
        {bookings.map(b => <tr key={b.id}><td>{b.sports_facilities?.name ?? facilities.find(f => f.id === b.facility_id)?.name ?? "سالن"}</td><td>{b.title}</td><td>{formatSportsDateTime(b.starts_at)}</td><td>{formatSportsDateTime(b.ends_at)}</td><td>{({pending:"در انتظار بررسی",approved:"تأییدشده",rejected:"ردشده",cancelled:"لغوشده"} as Record<string,string>)[b.status] ?? b.status}</td>{managerRoles.has(role) && <td>{b.status === "pending" ? <><button className="button button-primary" disabled={busy} onClick={() => void decide(b.id,"approved")}>تأیید</button> <button className="button button-quiet" disabled={busy} onClick={() => void decide(b.id,"rejected")}>رد</button></> : "—"}</td>}</tr>)}
        {!bookings.length && <tr><td colSpan={managerRoles.has(role) ? 6 : 5} className="empty-cell">درخواستی ثبت نشده است.</td></tr>}
      </tbody></table></div></section>
    </>}
    {message && <div className="notice" role="status">{message}</div>}
  </main>;
}
