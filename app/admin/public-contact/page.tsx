"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type ContactRow = {
  president_phone: string | null; secretary_phone: string | null;
  telegram_url: string | null; instagram_url: string | null; bale_url: string | null;
  is_public: boolean;
};

const empty: ContactRow = {
  president_phone: "", secretary_phone: "", telegram_url: "",
  instagram_url: "", bale_url: "", is_public: false,
};

export default function PublicContactSettingsPage() {
  const [memberships,setMemberships]=useState<Membership[]>([]);
  const [tenantId,setTenantId]=useState("");
  const [userId,setUserId]=useState("");
  const [form,setForm]=useState<ContactRow>(empty);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    let active=true;
    void (async()=>{
      try {
        const s=createSupabaseBrowserClient();
        const {data:{user}}=await s.auth.getUser();
        if(!user){window.location.href="/login?next=%2Fadmin%2Fpublic-contact";return;}
        const {data,error}=await s.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active")
          .in("role",["owner","admin"]);
        if(error)throw error;
        const rows=(data??[]) as unknown as Membership[];
        if(!active)return;
        setUserId(user.id);setMemberships(rows);
        let remembered="";try{remembered=window.localStorage.getItem("metatya:sports-os:last-tenant:"+user.id)??"";}catch{}
        const selected=rows.find(x=>x.tenant_id===remembered)??(rows.length===1?rows[0]:null);
        if(selected)setTenantId(selected.tenant_id);
        else if(!rows.length)setMessage("دسترسی مالک یا مدیر سازمان فعال پیدا نشد.");
      }catch(e){if(active)setMessage(e instanceof Error?e.message:"دریافت دسترسی ناموفق بود.");}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(!tenantId)return;
    let active=true;
    void (async()=>{
      const s=createSupabaseBrowserClient();
      const {data,error}=await s.from("sports_tenant_public_contacts")
        .select("president_phone,secretary_phone,telegram_url,instagram_url,bale_url,is_public")
        .eq("tenant_id",tenantId).maybeSingle();
      if(!active)return;
      if(error){setMessage("ساختار اطلاعات تماس هنوز در دیتابیس فعال نشده است؛ ابتدا Migration مربوطه باید در محیط مجاز اجرا شود.");return;}
      setForm(data?{...empty,...data}:empty);
      setMessage("");
    })();
    return()=>{active=false;};
  },[tenantId]);

  function set<K extends keyof ContactRow>(key:K,value:ContactRow[K]) {
    setForm(current=>({...current,[key]:value}));
  }

  async function save(){
    if(!tenantId||!userId)return;
    setBusy(true);setMessage("");
    try{
      const s=createSupabaseBrowserClient();
      const values={
        president_phone:form.president_phone?.trim()||null,
        secretary_phone:form.secretary_phone?.trim()||null,
        telegram_url:form.telegram_url?.trim()||null,
        instagram_url:form.instagram_url?.trim()||null,
        bale_url:form.bale_url?.trim()||null,
        is_public:form.is_public,
        updated_by:userId,updated_at:new Date().toISOString(),
      };
      const {data:existing,error:lookupError}=await s.from("sports_tenant_public_contacts")
        .select("id").eq("tenant_id",tenantId).maybeSingle();
      if(lookupError)throw lookupError;
      const result=existing
        ? await s.from("sports_tenant_public_contacts").update(values).eq("tenant_id",tenantId)
        : await s.from("sports_tenant_public_contacts").insert({...values,tenant_id:tenantId,created_by:userId});
      if(result.error)throw result.error;
      setMessage("اطلاعات تماس ذخیره شد. فقط در صورت فعال بودن انتشار عمومی در سایت نمایش داده می‌شود.");
    }catch(e){setMessage(e instanceof Error?e.message:"ذخیره اطلاعات ناموفق بود.");}
    finally{setBusy(false);}
  }

  if(loading)return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;
  return <main className="content-area" dir="rtl" style={{maxWidth:960,margin:"0 auto",padding:24}}>
    <header className="section-heading">
      <div><span className="eyebrow">PUBLIC FEDERATION CONTACT</span><h1>اطلاعات تماس رسمی هیئت</h1><p>شماره‌ها و شناسه‌های رسمی که در بخش ارتباط با هیئت سایت نمایش داده می‌شوند.</p></div>
      <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
    </header>
    {memberships.length>1&&<label className="field">سازمان فعال<select value={tenantId} onChange={e=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m=><option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name??"سازمان"}</option>)}</select></label>}
    <section className="content-panel">
      <div className="form-grid">
        <label className="field"><span>تلفن کاری رئیس هیئت</span><input dir="ltr" type="tel" value={form.president_phone??""} onChange={e=>set("president_phone",e.target.value)} placeholder="شماره رسمی قابل انتشار"/></label>
        <label className="field"><span>تلفن کاری دبیر هیئت</span><input dir="ltr" type="tel" value={form.secretary_phone??""} onChange={e=>set("secretary_phone",e.target.value)} placeholder="شماره رسمی قابل انتشار"/></label>
        <label className="field"><span>لینک تلگرام</span><input dir="ltr" type="url" value={form.telegram_url??""} onChange={e=>set("telegram_url",e.target.value)} placeholder="https://t.me/username"/></label>
        <label className="field"><span>لینک اینستاگرام</span><input dir="ltr" type="url" value={form.instagram_url??""} onChange={e=>set("instagram_url",e.target.value)} placeholder="https://instagram.com/username"/></label>
        <label className="field"><span>لینک بله</span><input dir="ltr" type="url" value={form.bale_url??""} onChange={e=>set("bale_url",e.target.value)} placeholder="https://ble.ir/username"/></label>
      </div>
      <label className="field" style={{display:"flex",alignItems:"center",gap:10,marginTop:20}}>
        <input type="checkbox" checked={form.is_public} onChange={e=>set("is_public",e.target.checked)}/>
        <span>انتشار عمومی اطلاعات تکمیل‌شده در سایت</span>
      </label>
      <p className="module-note">فقط شماره‌های کاری و راه‌های ارتباطی رسمی را وارد کنید. اطلاعات تا زمان فعال‌کردن انتشار عمومی، در سایت نمایش داده نمی‌شود. لینک شبکه‌ها باید با https:// آغاز شود.</p>
      <div className="form-actions"><button className="button button-primary" disabled={busy||!tenantId} onClick={()=>void save()}>{busy?"در حال ذخیره…":"ذخیره اطلاعات تماس"}</button></div>
      {message&&<p role="status" className="module-note">{message}</p>}
    </section>
  </main>;
}
