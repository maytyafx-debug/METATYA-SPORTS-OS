"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Team = { id: string; name: string; season: string | null; age_group: string | null; sport_catalogue_id: string };
type Session = { id: string; title: string; team_id: string; starts_at: string; ends_at: string; location: string | null; status: string };
type RosterEntry = { member_id: string; sports_members: { full_name: string; membership_number: string | null; category: string | null } };
type AttendanceStatus = "present" | "absent" | "late" | "excused";
type AttendanceRow = { member_id: string; attendance_status: AttendanceStatus; note?: string | null };
type Workspace = {
  assignments: { id: string; team_id: string; role: string; starts_on: string; ends_on: string | null }[];
  teams: Team[];
  roster: { id: string; team_id: string; member_id: string; sports_members: { full_name: string; membership_number: string | null; category: string | null } }[];
  sessions: Session[];
  permissions: { canViewAssignedTeams: boolean; canViewAssignedSessions: boolean; canCreateSessions: boolean; canEditAttendance: boolean };
};
const roleNames: Record<string,string> = {
  head_coach: "سرمربی", assistant_coach: "مربی کمکی", team_manager: "مسئول تیم",
  medical_staff: "کادر پزشکی", technical_staff: "کادر فنی"
};
const statusNames: Record<AttendanceStatus,string> = { present: "حاضر", absent: "غایب", late: "با تأخیر", excused: "موجه" };

export default function CoachWorkspacePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState("");\n  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [message, setMessage] = useState("در حال دریافت اطلاعات…");
  const [busy, setBusy] = useState(false);
  const [teamId, setTeamId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState("");
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus | "">>({});
  const [attendanceNotes, setAttendanceNotes] = useState<Record<string, string>>({});
  const [attendanceMessage, setAttendanceMessage] = useState("");

  const loadWorkspace = useCallback(async (tenantId: string) => {
    const response = await fetch("/api/sports/coach-workspace", {
      headers: { "x-tenant-id": tenantId }, cache: "no-store"
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "دریافت فضای کاری ناموفق بود.");
    setWorkspace(payload);
    if (!teamId && payload.teams?.length) setTeamId(payload.teams[0].id);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) { router.replace("/login"); return; }
        const { data: memberships, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active")
          .in("role", ["coach","staff"]);
        if (error) throw error;
        if (!memberships?.length) throw new Error("عضویت فعال مربی یا کارکنان برای این حساب پیدا نشد.");
        if (memberships.length > 1) throw new Error("این حساب به چند سازمان متصل است؛ ابتدا سازمان فعال را از پنل اصلی انتخاب کنید.");
        if (active) {
          await loadWorkspace(memberships[0].tenant_id);
          setMessage("");
        }
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); }
    }
    void load();
    return () => { active = false; };
  }, [router, loadWorkspace]);

  async function createSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !teamId) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/coach-workspace", {
        method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          team_id: teamId, title, starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(endsAt).toISOString(), location: location || null,
          capacity: capacity ? Number(capacity) : null
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت جلسه ناموفق بود.");
      setTitle(""); setStartsAt(""); setEndsAt(""); setLocation(""); setCapacity("");
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("نشست کاربری معتبر نیست.");
      const { data: memberships } = await supabase.from("sports_tenant_memberships")
        .select("tenant_id").eq("user_id", user.id).eq("status", "active").in("role", ["coach","staff"]);
      if (!memberships?.[0]) throw new Error("سازمان فعال پیدا نشد.");
      await loadWorkspace(memberships[0].tenant_id);
      setMessage("جلسه تمرین با موفقیت ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت جلسه انجام نشد."); }
    finally { setBusy(false); }
  }

  async function openAttendance(session: Session) {
    setActiveSession(session); setAttendanceMessage("در حال دریافت فهرست ورزشکاران…");
    setAttendance({}); setAttendanceNotes({});
    try {
      const response = await fetch("/api/sports/training/attendance?session_id=" + encodeURIComponent(session.id), { cache: "no-store", headers: { "x-tenant-id": tenantId } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "دریافت حضور و غیاب ناموفق بود.");
      const values: Record<string, AttendanceStatus | ""> = {};
      const notes: Record<string, string> = {};
      for (const row of (payload.attendance ?? []) as AttendanceRow[]) {
        values[row.member_id] = row.attendance_status;
        notes[row.member_id] = row.note ?? "";
      }
      setAttendance(values); setAttendanceNotes(notes);
      setAttendanceMessage("");
    } catch (error) { setAttendanceMessage(error instanceof Error ? error.message : "دریافت فهرست ناموفق بود."); }
  }

  async function saveAttendance() {
    if (!activeSession) return;
    const entries = Object.entries(attendance).filter(([, value]) => value !== "").map(([member_id, attendance_status]) => ({
      member_id, attendance_status, note: attendanceNotes[member_id] || null
    }));
    if (!entries.length) { setAttendanceMessage("برای ذخیره، وضعیت حداقل یک ورزشکار را انتخاب کنید."); return; }
    setBusy(true); setAttendanceMessage("");
    try {
      const response = await fetch("/api/sports/training/attendance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: activeSession.id, entries })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ذخیره حضور و غیاب ناموفق بود.");
      setAttendanceMessage("حضور و غیاب ذخیره شد.");
    } catch (error) { setAttendanceMessage(error instanceof Error ? error.message : "ذخیره انجام نشد."); }
    finally { setBusy(false); }
  }

  return <main className="content-area" dir="rtl" style={{maxWidth:1100,margin:"0 auto",padding:24}}>
    <header className="section-heading"><div><span className="eyebrow">METATYA SPORTS OS · TEAM WORKSPACE</span><h1>فضای کاری مربیان و کارکنان</h1><p>عملیات فقط در تیم‌هایی که مسئولیت فعال دارید مجاز است.</p></div><Link href="/portal" className="button button-quiet">درگاه عمومی</Link></header>
    {message && <section className="content-panel"><p role="status">{message}</p></section>}
    {workspace && <>
      <section className="content-panel"><h2>مسئولیت‌های فعال</h2>
        {workspace.assignments.length ? <div className="table-wrap"><table><thead><tr><th>تیم</th><th>مسئولیت</th><th>شروع</th><th>پایان</th></tr></thead><tbody>
          {workspace.assignments.map(a => <tr key={a.id}><td>{workspace.teams.find(t=>t.id===a.team_id)?.name ?? "تیم"}</td><td>{roleNames[a.role] ?? a.role}</td><td>{a.starts_on}</td><td>{a.ends_on ?? "فعال"}</td></tr>)}
        </tbody></table></div> : <p>در حال حاضر مسئولیت فعالی برای حساب شما ثبت نشده است.</p>}
      </section>

      {workspace.permissions.canCreateSessions && workspace.teams.length > 0 && <section className="content-panel">
        <h2>ثبت جلسه تمرین</h2>
        <form onSubmit={createSession} className="form-grid">
          <label>تیم<select required value={teamId} onChange={e=>setTeamId(e.target.value)}>{workspace.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label>عنوان جلسه<input required minLength={2} maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} /></label>
          <label>زمان شروع<input required type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} /></label>
          <label>زمان پایان<input required type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)} /></label>
          <label>محل برگزاری<input maxLength={180} value={location} onChange={e=>setLocation(e.target.value)} /></label>
          <label>ظرفیت (اختیاری)<input type="number" min={1} max={10000} value={capacity} onChange={e=>setCapacity(e.target.value)} /></label>
          <button type="submit" disabled={busy || !teamId}>{busy ? "در حال ثبت…" : "ثبت جلسه"}</button>
        </form>
      </section>}

      {workspace.permissions.canViewAssignedSessions && <section className="content-panel"><h2>جلسات تمرین تیم‌های شما</h2>
        {workspace.sessions.length ? <div className="table-wrap"><table><thead><tr><th>جلسه</th><th>تیم</th><th>شروع</th><th>پایان</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {workspace.sessions.map(s=><tr key={s.id}><td>{s.title}</td><td>{workspace.teams.find(t=>t.id===s.team_id)?.name ?? "—"}</td><td>{new Date(s.starts_at).toLocaleString("fa-IR")}</td><td>{new Date(s.ends_at).toLocaleString("fa-IR")}</td><td>{s.status==="planned"?"برنامه‌ریزی‌شده":s.status==="completed"?"برگزارشده":"لغوشده"}</td><td><button type="button" disabled={s.status!=="planned" || busy} onClick={()=>void openAttendance(s)}>ثبت حضور و غیاب</button></td></tr>)}
        </tbody></table></div> : <p>جلسه‌ای به تیم‌های شما تخصیص نیافته است.</p>}
      </section>}

      {activeSession && <section className="content-panel">
        <div className="section-heading"><h2>حضور و غیاب: {activeSession.title}</h2><button type="button" className="button button-quiet" onClick={()=>setActiveSession(null)}>بستن</button></div>
        {attendanceMessage && <p role="status">{attendanceMessage}</p>}
        {workspace.roster.filter(r=>r.team_id===activeSession.team_id).length ? <div className="table-wrap"><table><thead><tr><th>ورزشکار</th><th>شماره عضویت</th><th>وضعیت</th><th>یادداشت</th></tr></thead><tbody>
          {workspace.roster.filter(r=>r.team_id===activeSession.team_id).map(r=><tr key={r.member_id}>
            <td>{r.sports_members.full_name}</td><td>{r.sports_members.membership_number ?? "—"}</td>
            <td><select value={attendance[r.member_id] ?? ""} onChange={e=>setAttendance(old=>({...old,[r.member_id]:e.target.value as AttendanceStatus | ""}))}>
              <option value="">ثبت نشده</option>{(Object.keys(statusNames) as AttendanceStatus[]).map(s=><option key={s} value={s}>{statusNames[s]}</option>)}
            </select></td>
            <td><input maxLength={500} value={attendanceNotes[r.member_id] ?? ""} onChange={e=>setAttendanceNotes(old=>({...old,[r.member_id]:e.target.value}))} /></td>
          </tr>)}
        </tbody></table></div> : <p>فهرست ورزشکاران فعال این تیم هنوز توسط مدیر سازمان ثبت نشده است.</p>}
        <button type="button" disabled={busy || !workspace.roster.some(r=>r.team_id===activeSession.team_id)} onClick={()=>void saveAttendance()}>{busy ? "در حال ذخیره…" : "ذخیره حضور و غیاب"}</button>
      </section>}
      <p className="module-note">مربی فقط می‌تواند برای تیم‌های تخصیص‌یافته به خودش جلسه بسازد و حضور ورزشکاران فعال همان تیم را ثبت کند. مدیریت فهرست تیم و تخصیص اعضا همچنان در اختیار مدیر سازمان است.</p>
    </>}
  </main>;
}
