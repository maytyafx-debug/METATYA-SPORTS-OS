"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type ChangeRequest = { id: string; member_id: string; member_name: string | null; target_type: string; target_id: string; field_name: string; requested_value: { value: string | number | null }; reason: string; status: string; review_note: string | null; created_at: string };
type Payload = { error?: string; requests?: ChangeRequest[] };
const typeLabels: Record<string,string> = { profile: "مشخصات پرونده", honor: "افتخار", result: "نتیجه مسابقه" };
const statusLabels: Record<string,string> = { pending: "در انتظار بررسی", approved: "تأیید و اعمال شد", rejected: "ردشده", needs_info: "نیازمند اطلاعات" };
const fieldLabels: Record<string,string> = { full_name: "نام و نام‌خانوادگی", sport_type: "رشته", category: "رده", title: "عنوان", competition_name: "نام مسابقه", achievement_year: "سال افتخار", achievement_level: "سطح افتخار", medal_type: "نوع مدال", description: "شرح", score: "امتیاز", rank: "رتبه", notes: "توضیحات نتیجه" };

export default function MemberRecordRequestsPage() {
  const [memberships,setMemberships] = useState<Membership[]>([]);
  const [tenantId,setTenantId] = useState("");
  const [requests,setRequests] = useState<ChangeRequest[]>([]);
  const [ready,setReady] = useState(false);
  const [loading,setLoading] = useState(false);
  const [busyId,setBusyId] = useState("");
  const [message,setMessage] = useState("");
  const load = useCallback(async () => {
    if(!tenantId) return;
    setLoading(true);
    try {
      const response = await fetch("/api/sports/member-record-requests",{headers:{"x-tenant-id":tenantId},cache:"no-store"});
      const payload = await response.json() as Payload;
      if(!response.ok) throw new Error(payload.error || "دریافت درخواست‌ها ناموفق بود.");
      setRequests(payload.requests ?? []);
    } catch(error) { setMessage(error instanceof Error ? error.message : "دریافت درخواست‌ها ناموفق بود."); }
    finally { setLoading(false); }
  },[tenantId]);
  useEffect(() => {
    let active=true;
    async function init() {
      try {
        const supabase=createSupabaseBrowserClient();
        const {data:{user}}=await supabase.auth.getUser();
        if(!user){window.location.assign("/login?next=%2Fadmin%2Fmember-record-requests");return;}
        const {data,error}=await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active");
        if(error) throw error;
        const rows=((data??[]) as unknown as Membership[]).filter((row)=>["owner","admin"].includes(row.role));
        if(active){setMemberships(rows);if(!rows.length)setMessage("این بخش فقط برای مدیر مجاز سازمان در دسترس است.");else if(rows.length===1)setTenantId(rows[0].tenant_id);}
      } catch(error){if(active)setMessage(error instanceof Error?error.message:"بررسی دسترسی ناموفق بود.");}
      finally{if(active)setReady(true);}
    }
    void init();return()=>{active=false;};
  },[]);
  useEffect(()=>{void load();},[load]);
  async function decide(item:ChangeRequest,decision:"approved"|"rejected"|"needs_info"){
    const note=window.prompt(decision==="approved"?"یادداشت اعمال اصلاح (اختیاری):":"توضیح مدیر برای ورزشکار:");
    if(note===null)return;
    if(decision!=="approved"&&note.trim().length<3){setMessage("برای رد یا درخواست اطلاعات، توضیح لازم است.");return;}
    setBusyId(item.id);setMessage("");
    try{
      const response=await fetch("/api/sports/member-record-requests",{method:"PATCH",headers:{"Content-Type":"application/json","x-tenant-id":tenantId},body:JSON.stringify({id:item.id,decision,note:note.trim()}),cache:"no-store"});
      const payload=await response.json() as {error?:string};
      if(!response.ok)throw new Error(payload.error||"بررسی درخواست ناموفق بود.");
      await load();setMessage(decision==="approved"?"اصلاح در پرونده اصلی اعمال و در سابقه ثبت شد.":"تصمیم مدیر ثبت شد.");
    }catch(error){setMessage(error instanceof Error?error.message:"بررسی درخواست ناموفق بود.");}
    finally{setBusyId("");}
  }
  if(!ready)return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;
  return <main className="public-portal" dir="rtl">
    <header className="public-header"><Link href="/admin" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>MEMBER RECORD CORRECTIONS</small></span></Link><Link href="/admin" className="public-admin-link">بازگشت به مدیریت</Link></header>
    <section className="public-section">
      <div className="public-section-heading"><span className="public-eyebrow">ATHLETE CORRECTION REQUESTS</span><h1>درخواست‌های اصلاح سوابق</h1><p>با تأیید مدیر، اصلاح روی پرونده رسمی اعمال و تصمیم آن ثبت می‌شود.</p></div>
      {memberships.length>1&&<label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(e)=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m=><option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name??m.tenant_id}</option>)}</select></label>}
      {tenantId&&<section className="content-panel"><div className="section-heading"><div><span className="eyebrow">RECORD CORRECTION QUEUE</span><h2>صف درخواست‌ها</h2></div><span className="status-chip">{requests.length} درخواست</span></div>
        {loading?<p className="empty-cell">در حال دریافت درخواست‌ها…</p>:requests.length?<div className="record-list">{requests.map(item=><article className="record-row" key={item.id}><div>
          <strong>{item.member_name||"ورزشکار"} — {typeLabels[item.target_type]??item.target_type} / {fieldLabels[item.field_name]??item.field_name}</strong>
          <small>مقدار پیشنهادی: {String(item.requested_value?.value??"—")}</small><small>دلیل ورزشکار: {item.reason}</small>
          <small>وضعیت: {statusLabels[item.status]??item.status}</small>{item.review_note&&<small>یادداشت مدیر: {item.review_note}</small>}
          {["pending","needs_info"].includes(item.status)&&<div className="form-actions"><button type="button" className="button button-primary" disabled={Boolean(busyId)} onClick={()=>void decide(item,"approved")}>تأیید و اعمال اصلاح</button><button type="button" className="button button-quiet" disabled={Boolean(busyId)} onClick={()=>void decide(item,"needs_info")}>درخواست توضیح</button><button type="button" className="button button-quiet" disabled={Boolean(busyId)} onClick={()=>void decide(item,"rejected")}>رد درخواست</button></div>}
        </div><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></article>)}</div>:<p className="empty-cell">درخواستی برای بررسی ثبت نشده است.</p>}
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={()=>void load()} disabled={loading}>به‌روزرسانی</button></div>
      </section>}
      {message&&<p className="public-form-message" role="status">{message}</p>}
    </section>
  </main>;
}
