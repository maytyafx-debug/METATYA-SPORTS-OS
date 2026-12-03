"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Workspace = {
  assignments: { id: string; team_id: string; role: string; starts_on: string; ends_on: string | null }[];
  teams: { id: string; name: string; season: string | null; age_group: string | null }[];
  sessions: { id: string; title: string; starts_at: string; ends_at: string; location: string | null; status: string }[];
  permissions: { canViewAssignedTeams: boolean; canViewAssignedSessions: boolean; canCreateSessions: boolean; canEditAttendance: boolean };
};
const roleNames: Record<string,string> = {
  head_coach: "سرمربی", assistant_coach: "مربی کمکی", team_manager: "مسئول تیم",
  medical_staff: "کادر پزشکی", technical_staff: "کادر فنی"
};
export default function CoachWorkspacePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [message, setMessage] = useState("در حال دریافت اطلاعات…");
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
        if (memberships.length > 1) { throw new Error("این حساب به چند سازمان متصل است؛ انتخاب سازمان باید از پنل اصلی انجام شود."); }
        if (active) setTenantId(memberships[0].tenant_id);
        const response = await fetch("/api/sports/coach-workspace", {
          headers: { "x-tenant-id": memberships[0].tenant_id }, cache: "no-store"
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "دریافت فضای کاری ناموفق بود.");
        if (active) { setWorkspace(payload); setMessage(""); }
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); }
    }
    void load();
    return () => { active = false; };
  }, [router]);
  return <main className="content-area" dir="rtl" style={{maxWidth:1100,margin:"0 auto",padding:24}}>
    <header className="section-heading"><div><span className="eyebrow">METATYA SPORTS OS · TEAM WORKSPACE</span><h1>فضای کاری مربیان و کارکنان</h1><p>نمایش محدود اطلاعات بر اساس حساب متصل و مسئولیت‌های فعال.</p></div><Link href="/portal" className="button button-quiet">درگاه عمومی</Link></header>
    {message && <section className="content-panel"><p role="status">{message}</p></section>}
    {workspace && <>
      <section className="content-panel"><h2>مسئولیت‌های فعال</h2>
        {workspace.assignments.length ? <div className="table-wrap"><table><thead><tr><th>تیم</th><th>مسئولیت</th><th>شروع</th><th>پایان</th></tr></thead><tbody>
          {workspace.assignments.map(a => <tr key={a.id}><td>{workspace.teams.find(t=>t.id===a.team_id)?.name ?? "تیم"}</td><td>{roleNames[a.role] ?? a.role}</td><td>{a.starts_on}</td><td>{a.ends_on ?? "فعال"}</td></tr>)}
        </tbody></table></div> : <p>در حال حاضر مسئولیت فعالی برای حساب شما ثبت نشده است.</p>}
      </section>
      {workspace.permissions.canViewAssignedSessions && <section className="content-panel"><h2>جلسات تمرین تخصیص‌یافته</h2>
        {workspace.sessions.length ? <div className="table-wrap"><table><thead><tr><th>جلسه</th><th>شروع</th><th>پایان</th><th>مکان</th><th>وضعیت</th></tr></thead><tbody>
          {workspace.sessions.map(s=><tr key={s.id}><td>{s.title}</td><td>{new Date(s.starts_at).toLocaleString("fa-IR")}</td><td>{new Date(s.ends_at).toLocaleString("fa-IR")}</td><td>{s.location ?? "—"}</td><td>{s.status==="planned"?"برنامه‌ریزی‌شده":s.status==="completed"?"برگزارشده":"لغوشده"}</td></tr>)}
        </tbody></table></div> : <p>جلسه‌ای به‌عنوان مربی مسئول به شما تخصیص نیافته است.</p>}
      </section>}
      <p className="module-note">در این نسخه، دسترسی فقط مشاهده است؛ ایجاد جلسه و تغییر حضور و غیاب همچنان در اختیار مدیر سازمان باقی می‌ماند.</p>
    </>}
  </main>;
}
