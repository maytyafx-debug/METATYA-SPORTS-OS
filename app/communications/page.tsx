"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Tenant = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string; status: string } | null };
type Announcement = { id: string; title: string; summary: string; body: string; category: "news"|"notice"|"general"; is_public: boolean; published_at: string|null; created_at: string };
const labels = { news: "خبر", notice: "اطلاعیه", general: "عمومی" };

export default function CommunicationsPage() {
  const [tenants,setTenants]=useState<Tenant[]>([]), [tenantId,setTenantId]=useState("");
  const [items,setItems]=useState<Announcement[]>([]), [title,setTitle]=useState(""), [summary,setSummary]=useState(""), [body,setBody]=useState("");
  const [category,setCategory]=useState<Announcement["category"]>("news"), [busy,setBusy]=useState(false), [message,setMessage]=useState("");
  const supabase=createSupabaseBrowserClient();
  const headers = { "Content-Type":"application/json", "x-tenant-id":tenantId };
  const load=useCallback(async()=>{
    if(!tenantId)return;
    const response=await fetch("/api/sports/announcements",{headers:{"x-tenant-id":tenantId},cache:"no-store"});
    const data=await response.json(); if(!response.ok)throw new Error(data.error||"دریافت اخبار ناموفق بود.");
    setItems(data.announcements??[]);
  },[tenantId]);
  useEffect(()=>{let active=true;(async()=>{
    const {data:{user}}=await supabase.auth.getUser();
    if(!user){location.assign("/login");return;}
    const {data,error}=await supabase.from("sports_tenant_memberships").select("tenant_id,role,sports_tenants!inner(name,slug,status)").eq("user_id",user.id).eq("status","active").in("role",["owner","admin","staff"]).eq("sports_tenants.status","active");
    if(error)throw error;
    if(active){const rows=(data??[]) as unknown as Tenant[];setTenants(rows);if(rows.length===1)setTenantId(rows[0].tenant_id);}
  })().catch(e=>{if(active)setMessage(e instanceof Error?e.message:"خطای دریافت سازمان‌ها");});return()=>{active=false;};},[]);
  useEffect(()=>{load().catch(e=>setMessage(e instanceof Error?e.message:"خطای دریافت اخبار"));},[load]);
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setMessage("");try{
    const response=await fetch("/api/sports/announcements",{method:"POST",headers,body:JSON.stringify({title,summary,body,category})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت خبر ناموفق بود.");
    setTitle("");setSummary("");setBody("");await load();setMessage("خبر به‌صورت پیش‌نویس ذخیره شد.");
  }catch(e){setMessage(e instanceof Error?e.message:"ثبت خبر ناموفق بود.");}finally{setBusy(false);}}
  async function publish(item:Announcement,is_public:boolean){setBusy(true);setMessage("");try{
    const response=await fetch("/api/sports/announcements",{method:"PATCH",headers,body:JSON.stringify({id:item.id,is_public})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"تغییر وضعیت انتشار ناموفق بود.");
    await load();setMessage(is_public?"خبر منتشر شد.":"خبر از انتشار خارج شد.");
  }catch(e){setMessage(e instanceof Error?e.message:"عملیات ناموفق بود.");}finally{setBusy(false);}}
  return <main className="content-area" style={{maxWidth:1100,margin:"0 auto",padding:24}}>
    <p><Link href="/">بازگشت به داشبورد</Link></p>
    <h1>مدیریت اخبار و اطلاعیه‌های هیئت</h1>
    <p>ثبت خبر ابتدا به‌صورت پیش‌نویس انجام می‌شود؛ انتشار فقط با اقدام مدیر مجاز صورت می‌گیرد.</p>
    <label>سازمان فعال <select value={tenantId} onChange={e=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{tenants.map(t=><option key={t.tenant_id} value={t.tenant_id}>{t.sports_tenants?.name} — {t.role}</option>)}</select></label>
    {tenantId&&<form onSubmit={submit} style={{display:"grid",gap:12,margin:"24px 0"}}>
      <h2>ثبت خبر جدید</h2>
      <label>عنوان<input required minLength={3} maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>خلاصه<input required minLength={3} maxLength={500} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
      <label>متن خبر<textarea required minLength={3} maxLength={12000} rows={7} value={body} onChange={e=>setBody(e.target.value)}/></label>
      <label>دسته‌بندی<select value={category} onChange={e=>setCategory(e.target.value as Announcement["category"])}><option value="news">خبر</option><option value="notice">اطلاعیه</option><option value="general">عمومی</option></select></label>
      <button disabled={busy}>ذخیره پیش‌نویس</button>
    </form>}
    <h2>خبرهای ثبت‌شده</h2>
    {items.map(item=><article key={item.id} style={{border:"1px solid #8885",borderRadius:12,padding:16,margin:"12px 0"}}>
      <small>{labels[item.category]} · {item.is_public?"منتشرشده":"پیش‌نویس"}</small><h3>{item.title}</h3><p>{item.summary}</p><p>{item.body}</p>
      <button disabled={busy} onClick={()=>publish(item,!item.is_public)}>{item.is_public?"لغو انتشار":"انتشار عمومی"}</button>
    </article>)}
    {tenantId&&items.length===0&&<p>هنوز خبری برای این سازمان ثبت نشده است.</p>}
    {message&&<p role="status">{message}</p>}
  </main>;
}
