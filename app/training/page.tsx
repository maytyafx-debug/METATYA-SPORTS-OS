"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fromSportsDateTimeLocal, formatSportsDateTime } from "@/lib/sports/date-time";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string; status: string } | null };
type Member = { id: string; full_name: string; membership_number: string | null; sport_type: string | null; status: string };
type Coach = { member_id: string; professional_status: string; sports_members: { full_name: string; sport_type: string | null } | null };
type Session = {
  id: string; title: string; sport_catalogue_id: string | null; coach_member_id: string | null;
  coach_name: string | null; starts_at: string; ends_at: string; location: string | null;
  capacity: number | null; status: "planned" | "completed" | "cancelled"; notes: string | null;
};
type Attendance = {
  id: string; member_id: string; attendance_status: string; note: string | null;
  sports_members: { full_name: string; membership_number: string | null } | null;
};
const statusLabels: Record<string, string> = {
  planned: "برنامه‌ریزی‌شده", completed: "برگزارشده", cancelled: "لغوشده",
  present: "حاضر", absent: "غایب", late: "با تأخیر", excused: "موجه",
};

export default function TrainingOperationsPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSession, setSelectedSession] = useState("");
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [attendanceStatus, setAttendanceStatus] = useState<Record<string, string>>({});
  const [attendanceNotes, setAttendanceNotes] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [sportCatalogueId, setSportCatalogueId] = useState("");
  const [coachMemberId, setCoachMemberId] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("x-tenant-id", tenantId);
    if (init.body) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, cache: "no-store" });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); throw new Error("برای ادامه وارد حساب شوید."); }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId, router]);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const [sessionPayload, memberPayload, coachPayload] = await Promise.all([
      api("/api/sports/training/sessions"),
      api("/api/sports/members"),
      api("/api/sports/specialists?kind=coach"),
    ]);
    setSessions(sessionPayload.sessions ?? []);
    setMembers((memberPayload.members ?? []).filter((member: Member) => member.status === "active"));
    setCoaches((coachPayload.specialists ?? []).filter((coach: Coach) => coach.member_id && coach.professional_status === "active"));
  }, [api, tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active")
          .in("role", ["owner", "admin"]);
        if (error) throw error;
        const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.sports_tenants?.slug === "ilam-shooting");
        if (!active) return;
        setMemberships(rows);
        if (rows.length === 1) setTenantId(rows[0].tenant_id);
        if (!rows.length) setMessage("این حساب عضویت فعال مدیریتی در هیئت تیراندازی استان ایلام ندارد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setSessions([]); setMembers([]); setCoaches([]); setSelectedSession("");
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void load().catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  async function createSession(event: FormEvent) {
    event.preventDefault();
    const starts = fromSportsDateTimeLocal(startsAt);
    const ends = fromSportsDateTimeLocal(endsAt);
    if (!starts || !ends || new Date(ends) <= new Date(starts)) {
      setMessage("زمان پایان باید پس از زمان شروع باشد.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      await api("/api/sports/training/sessions", {
        method: "POST",
        body: JSON.stringify({
          title, sport_catalogue_id: sportCatalogueId || null, coach_member_id: coachMemberId || null,
          starts_at: starts, ends_at: ends, location: location || null,
          capacity: capacity || null, notes: notes || null,
        }),
      });
      setTitle(""); setSportCatalogueId(""); setCoachMemberId(""); setStartsAt(""); setEndsAt("");
      setLocation(""); setCapacity(""); setNotes("");
      await load();
      setMessage("جلسه تمرین ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت جلسه ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function openAttendance(session: Session) {
    setSelectedSession(session.id); setMessage(""); setAttendance([]); setAttendanceStatus({}); setAttendanceNotes({});
    try {
      const payload = await api("/api/sports/training/attendance?session_id=" + encodeURIComponent(session.id));
      const rows: Attendance[] = payload.attendance ?? [];
      setAttendance(rows);
      setAttendanceStatus(Object.fromEntries(rows.map((row) => [row.member_id, row.attendance_status])));
      setAttendanceNotes(Object.fromEntries(rows.map((row) => [row.member_id, row.note ?? ""])));
    } catch (error) { setMessage(error instanceof Error ? error.message : "دریافت حضور و غیاب ناموفق بود."); }
  }

  async function saveAttendance() {
    const entries = Object.entries(attendanceStatus).filter(([, status]) => status).map(([member_id, attendance_status]) => ({
      member_id, attendance_status, note: attendanceNotes[member_id] ?? null,
    }));
    if (!entries.length) { setMessage("برای ثبت، وضعیت حداقل یک ورزشکار را انتخاب کنید."); return; }
    setBusy(true); setMessage("");
    try {
      await api("/api/sports/training/attendance", { method: "POST", body: JSON.stringify({ session_id: selectedSession, entries }) });
      await openAttendance(sessions.find((item) => item.id === selectedSession)!);
      setMessage("حضور و غیاب ذخیره شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت حضور و غیاب ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function finishSession(session: Session, status: "completed" | "cancelled") {
    setBusy(true); setMessage("");
    try {
      await api("/api/sports/training/sessions", { method: "PATCH", body: JSON.stringify({ id: session.id, status }) });
      if (selectedSession === session.id) { setSelectedSession(""); setAttendance([]); }
      await load();
      setMessage(status === "completed" ? "جلسه نهایی شد و حضور و غیاب آن قفل شد." : "جلسه لغو شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت جلسه ناموفق بود."); }
    finally { setBusy(false); }
  }

  const selected = sessions.find((session) => session.id === selectedSession);
  return (
    <main className="content-area" dir="rtl" style={{ maxWidth: 1180, margin: "0 auto", padding: 24 }}>
      <header className="section-heading">
        <div><span className="eyebrow">SHARED TRAINING OPERATIONS</span><h1>برنامه تمرین و حضور و غیاب</h1><p>مدیریت جلسات مشترک برای رشته‌های ورزشی، تخصیص مربی و ثبت سابقه حضور ورزشکاران.</p></div>
        <div className="form-actions">
          {memberships.length > 1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
          <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
        </div>
      </header>
      {message && <p className="module-note" role="status">{message}</p>}
      <section className="content-panel">
        <h2>تعریف جلسه تمرین</h2>
        <form className="form-grid" onSubmit={createSession}>
          <label className="field"><span>عنوان جلسه</span><input required minLength={2} maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <SportCatalogueField tenantId={tenantId} value={sportCatalogueId} onChange={(id) => setSportCatalogueId(id)} />
          <label className="field"><span>مربی مسئول (اختیاری)</span><select value={coachMemberId} onChange={(event) => setCoachMemberId(event.target.value)}><option value="">بدون تخصیص مربی</option>{coaches.map((coach) => <option key={coach.member_id} value={coach.member_id}>{coach.sports_members?.full_name ?? "مربی"}</option>)}</select></label>
          <label className="field"><span>شروع جلسه</span><input type="datetime-local" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
          <label className="field"><span>پایان جلسه</span><input type="datetime-local" required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
          <label className="field"><span>محل تمرین</span><input maxLength={180} value={location} onChange={(event) => setLocation(event.target.value)} /></label>
          <label className="field"><span>ظرفیت (اختیاری)</span><input type="number" min="1" max="10000" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label>
          <label className="field field-wide"><span>توضیحات</span><textarea rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <div className="form-actions form-span"><button className="button button-primary" disabled={busy || !tenantId}>{busy ? "در حال ثبت…" : "ثبت جلسه تمرین"}</button></div>
        </form>
      </section>
      <section className="content-panel">
        <h2>جلسات تمرین ({sessions.length})</h2>
        {loading ? <p>در حال دریافت…</p> : sessions.length === 0 ? <p className="empty-cell">جلسه‌ای ثبت نشده است.</p> : <div className="table-wrap"><table><thead><tr><th>جلسه</th><th>زمان</th><th>مربی</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {sessions.map((session) => <tr key={session.id}>
            <td><strong>{session.title}</strong><small>{session.location || "محل تعیین نشده"}</small></td>
            <td>{formatSportsDateTime(session.starts_at)} تا {formatSportsDateTime(session.ends_at)}</td>
            <td>{session.coach_name || "تعیین نشده"}</td><td>{statusLabels[session.status]}</td>
            <td><div className="form-actions"><button className="button button-quiet" disabled={session.status !== "planned"} onClick={() => void openAttendance(session)}>حضور و غیاب</button>
              {session.status === "planned" && <><button className="button button-primary" disabled={busy} onClick={() => void finishSession(session, "completed")}>پایان جلسه</button><button className="button button-quiet" disabled={busy} onClick={() => void finishSession(session, "cancelled")}>لغو</button></>}
            </div></td>
          </tr>)}
        </tbody></table></div>}
      </section>
      {selected && <section className="content-panel">
        <h2>حضور و غیاب: {selected.title}</h2>
        <p className="module-note">فقط وضعیت‌هایی که انتخاب می‌کنید ذخیره می‌شوند؛ موارد بدون انتخاب دست‌نخورده می‌مانند.</p>
        {members.length === 0 ? <p>عضو فعالی برای ثبت حضور و غیاب وجود ندارد.</p> : <div className="table-wrap"><table><thead><tr><th>ورزشکار</th><th>وضعیت</th><th>توضیح</th></tr></thead><tbody>
          {members.map((member) => <tr key={member.id}>
            <td>{member.full_name}<small>{member.membership_number || member.sport_type || ""}</small></td>
            <td><select value={attendanceStatus[member.id] ?? ""} onChange={(event) => setAttendanceStatus((current) => ({ ...current, [member.id]: event.target.value }))}><option value="">ثبت نشده</option><option value="present">حاضر</option><option value="absent">غایب</option><option value="late">با تأخیر</option><option value="excused">غیبت موجه</option></select></td>
            <td><input maxLength={500} value={attendanceNotes[member.id] ?? ""} onChange={(event) => setAttendanceNotes((current) => ({ ...current, [member.id]: event.target.value }))} /></td>
          </tr>)}
        </tbody></table></div>}
        <div className="form-actions"><button className="button button-primary" disabled={busy || selected.status !== "planned"} onClick={() => void saveAttendance()}>ذخیره حضور و غیاب</button><button className="button button-quiet" onClick={() => setSelectedSession("")}>بستن</button></div>
      </section>}
    </main>
  );
}
