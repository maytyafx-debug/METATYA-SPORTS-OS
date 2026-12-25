"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Honor = { id: string; title: string; honor_type: string; member_id: string | null; subject_name: string | null; competition_name: string | null; achievement_year: number; medal_type: string | null; submission_status: string; review_note: string | null; document_preview_url: string | null; created_at: string };
type Payload = { error?: string; honors?: Honor[] };
const labels: Record<string,string> = { pending: "در انتظار بررسی", approved: "تأییدشده", rejected: "ردشده", needs_info: "نیازمند اطلاعات" };
const typeLabels: Record<string,string> = { championship: "قهرمانی", cup: "جام", medal: "مدال", title: "عنوان", achievement: "دستاورد" };

export default function AthleteSubmissionsPage() {
  const [memberships,setMemberships] = useState<Membership[]>([]);
  const [tenantId,setTenantId] = useState("");
  const [honors,setHonors] = useState<Honor[]>([]);
  const [ready,setReady] = useState(false);
  const [loading,setLoading] = useState(false);
  const [busyId,setBusyId] = useState("");
  const [message,setMessage] = useState("");
  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const response = await fetch("/api/sports/honors",{headers:{"x-tenant-id":tenantId},cache:"no-store"});
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "دریافت سوابق ناموفق بود.");
      setHonors((payload.honors ?? []).filter((row) => Boolean(row.member_id) && row.submission_status !== "approved"));
    } catch(error) { setMessage(error instanceof Error ? error.message : "دریافت سوابق ناموفق بود."); }
    finally { setLoading(false); }
  },[tenantId]);
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {data:{user}} = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Fathlete-submissions"); return; }
        const {data,error} = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active");
        if (error) throw error;
        const rows = ((data ?? []) as unknown as Membership[]).filter((row) => ["owner","admin"].includes(row.role));
        if (active) { setMemberships(rows); if (!rows.length) setMessage("این بخش فقط برای مدیر مجاز سازمان در دسترس است."); else if (rows.length===1) setTenantId(rows[0].tenant_id); }
      } catch(error) { if(active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود."); }
      finally { if(active) setReady(true); }
    }
    void init(); return () => { active=false; };
  },[]);
  useEffect(() => { void load(); },[load]);
  async function review(honor: Honor,status:"approved"|"rejected"|"needs_info") {
    const note = window.prompt(status==="approved" ? "یادداشت بررسی (اختیاری):" : "توضیح مدیر برای ورزشکار:");
    if(note===null) return;
    if(status!=="approved" && note.trim().length<3) { setMessage("برای رد یا درخواست اطلاعات، توضیح لازم است."); return; }
    setBusyId(honor.id); setMessage("");
    try {
      const response = await fetch("/api/sports/honors",{method:"PATCH",headers:{"Content-Type":"application/json","x-tenant-id":tenantId},body:JSON.stringify({id:honor.id,action:"review",submission_status:status,review_note:note.trim()}),cache:"no-store"});
      const payload = await response.json() as {error?:string};
      if(!response.ok) throw new Error(payload.error || "ثبت تصمیم ناموفق بود.");
      await load(); setMessage("تصمیم بررسی ثبت شد؛ انتشار عمومی همچنان جداگانه و در اختیار مدیر است.");
    } catch(error) { setMessage(error instanceof Error ? error.message : "ثبت تصمیم ناموفق بود."); }
    finally { setBusyId(""); }
  }
  if(!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;
  return <main className="public-portal" dir="rtl">
    <header className="public-header"><Link href="/admin" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>ATHLETE SUBMISSION REVIEW</small></span></Link><Link href="/admin" className="public-admin-link">بازگشت به مدیریت</Link></header>
    <section className="public-section">
      <div className="public-section-heading"><span className="public-eyebrow">ATHLETE RECORD REVIEW</span><h1>بررسی سوابق ثبت‌شده توسط ورزشکاران</h1><p>تأیید سابقه به‌تنهایی آن را عمومی نمی‌کند؛ انتشار و رضایت همچنان مرحله مستقل مدیر است.</p></div>
      {memberships.length>1 && <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(e)=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m=><option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name ?? m.tenant_id}</option>)}</select></label>}
      {tenantId && <section className="content-panel"><div className="section-heading"><div><span className="eyebrow">SUBMISSION QUEUE</span><h2>صف بررسی سوابق</h2></div><span className="status-chip">{honors.length} پرونده</span></div>
        {loading ? <p className="empty-cell">در حال دریافت سوابق…</p> : honors.length ? <div className="record-list">{honors.map(h=><article className="record-row" key={h.id}><div>
          <strong>{h.subject_name || "ورزشکار"} — {h.title}</strong><small>{typeLabels[h.honor_type] ?? h.honor_type} · {h.competition_name || "بدون نام مسابقه"} · {h.achievement_year}</small>
          <small>وضعیت: {labels[h.submission_status] ?? h.submission_status}</small>{h.review_note && <small>یادداشت قبلی: {h.review_note}</small>}
          {h.document_preview_url && <a href={h.document_preview_url} target="_blank" rel="noreferrer">مشاهده مدرک پیوست (لینک موقت)</a>}
          <div className="form-actions"><button className="button button-primary" type="button" disabled={Boolean(busyId)} onClick={()=>void review(h,"approved")}>{busyId===h.id?"در حال ثبت…":"تأیید سابقه"}</button><button className="button button-quiet" type="button" disabled={Boolean(busyId)} onClick={()=>void review(h,"needs_info")}>درخواست تکمیل</button><button className="button button-quiet" type="button" disabled={Boolean(busyId)} onClick={()=>void review(h,"rejected")}>رد سابقه</button></div>
        </div><time>{new Date(h.created_at).toLocaleDateString("fa-IR")}</time></article>)}</div> : <p className="empty-cell">در حال حاضر سابقه‌ای در صف بررسی نیست.</p>}
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={()=>void load()} disabled={loading}>به‌روزرسانی</button><Link href="/honors" className="button button-quiet">مدیریت و انتشار تالار افتخارات</Link></div>
      </section>}
      {message && <p className="public-form-message" role="status">{message}</p>}
    </section>
  </main>;
}
