"use client";
import {FormEvent,useEffect,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
type Membership={tenant_id:string;role:string;sports_tenants:{name:string;slug:string}|null};
type Entry={id:string;name:string;organization_type:string;country_region:string|null;description:string|null;website_url:string|null;verification_status:string;last_verified_at:string|null};
const labels:Record<string,string>={international_federation:"فدراسیون بین‌المللی",continental_federation:"فدراسیون قاره‌ای",national_federation:"فدراسیون ملی",olympic_body:"نهاد المپیکی",official_resource:"منبع رسمی ورزشی"};
const managers=new Set(["owner","admin"]);
export default function GlobalSitesPage(){
 const router=useRouter();const [memberships,setMemberships]=useState<Membership[]>([]);const [tenantId,setTenantId]=useState("");const [entries,setEntries]=useState<Entry[]>([]);
 const [name,setName]=useState("");const [type,setType]=useState("international_federation");const [country,setCountry]=useState("");const [description,setDescription]=useState("");const [websiteUrl,setWebsiteUrl]=useState("");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);
 const role=memberships.find(x=>x.tenant_id===tenantId)?.role??"";
 async function api(path:string,method="GET",body?:unknown){
  const response=await fetch(path,{method,cache:"no-store",headers:{"x-tenant-id":tenantId,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();if(response.status===401){router.replace("/login");throw new Error("برای ادامه وارد حساب شوید.");}
  if(!response.ok)throw new Error(payload.error||"درخواست ناموفق بود.");return payload;
 }
 async function load(){if(!tenantId)return;const payload=await api("/api/sports/federations");setEntries(payload.entries??[]);}
 useEffect(()=>{let active=true;async function init(){
  const supabase=createSupabaseBrowserClient();const {data:{user}}=await supabase.auth.getUser();if(!user){router.replace("/login");return;}
  const {data,error}=await supabase.from("sports_tenant_memberships").select("tenant_id,role,sports_tenants!inner(name,slug,status)").eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active").eq("sports_tenants.slug","ilam-shooting");
  if(error){if(active)setMessage("دریافت عضویت سازمانی ناموفق بود.");return;}const rows=((data??[]) as unknown as Membership[]).filter((row)=>row.sports_tenants?.slug==="ilam-shooting");
  if(active){setMemberships(rows);if(rows.length===1)setTenantId(rows[0].tenant_id);}
 }void init();return()=>{active=false;};},[router]);
 useEffect(()=>{if(tenantId)void load().catch(e=>setMessage(e instanceof Error?e.message:"دریافت فهرست ناموفق بود."));else setEntries([]);},[tenantId]);
 async function createEntry(e:FormEvent){e.preventDefault();setBusy(true);setMessage("");try{
  await api("/api/sports/federations","POST",{name,organization_type:type,country_region:country||null,description:description||null,website_url:websiteUrl||null});
  setName("");setCountry("");setDescription("");setWebsiteUrl("");await load();setMessage("مرجع ثبت شد؛ نشانی سایت تا زمان بررسی خالی می‌ماند.");
 }catch(e){setMessage(e instanceof Error?e.message:"ثبت مرجع ناموفق بود.");}finally{setBusy(false);}}
 async function saveWebsite(id:string,url:string){setBusy(true);setMessage("");try{await api("/api/sports/federations","PATCH",{id,website_url:url||null});await load();setMessage("نشانی ذخیره شد و تا زمان بررسی، تأییدنشده است.");}catch(e){setMessage(e instanceof Error?e.message:"ذخیره نشانی ناموفق بود.");}finally{setBusy(false);}}
 async function verifyWebsite(id:string){setBusy(true);setMessage("");try{await api("/api/sports/federations","PATCH",{id,verification_status:"verified"});await load();setMessage("لینک به‌عنوان بررسی‌شده ثبت شد.");}catch(e){setMessage(e instanceof Error?e.message:"تأیید لینک ناموفق بود.");}finally{setBusy(false);}}
 return <main className="content-area" style={{maxWidth:1100,margin:"0 auto",padding:24}}>
  <header className="section-heading"><div><span className="eyebrow">GLOBAL SPORTS DIRECTORY</span><h1>فدراسیون‌ها و مراجع جهانی</h1><p>دفترچه مرجع فدراسیون‌های بین‌المللی، قاره‌ای، ملی و منابع رسمی ورزشی</p></div><Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link></header>
  <p className="module-note">هیچ اتصال API یا همگام‌سازی خارجی فعال نیست. نشانی سایت‌ها عمداً خالی می‌ماند تا فقط پس از بررسی منبع رسمی ثبت شود.</p>
  {memberships.length>1&&<label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={e=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m=><option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name??m.tenant_id}</option>)}</select></label>}
  {tenantId&&<>{managers.has(role)&&<section className="content-panel"><h2>ثبت مرجع جدید</h2><form className="form-grid" onSubmit={createEntry}>
   <label className="field"><span>نام مرجع</span><input required minLength={2} maxLength={180} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="field"><span>نوع مرجع</span><select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label className="field"><span>کشور / منطقه</span><input maxLength={120} value={country} onChange={e=>setCountry(e.target.value)}/></label>
   <label className="field"><span>توضیحات</span><input maxLength={1500} value={description} onChange={e=>setDescription(e.target.value)}/></label>
   <label className="field field-wide"><span>نشانی رسمی سایت (اختیاری)</span><input type="url" inputMode="url" placeholder="فعلاً خالی بماند" value={websiteUrl} onChange={e=>setWebsiteUrl(e.target.value)}/></label>
   <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت مرجع</button></div>
  </form></section>}
  <section className="content-panel"><h2>فهرست مراجع ثبت‌شده</h2><div className="table-wrap"><table><thead><tr><th>نام مرجع</th><th>دسته‌بندی</th><th>کشور / منطقه</th><th>وب‌سایت رسمی</th><th>وضعیت</th></tr></thead><tbody>
   {entries.map(entry=><tr key={entry.id}><td><strong>{entry.name}</strong>{entry.description&&<small>{entry.description}</small>}</td><td>{labels[entry.organization_type]??entry.organization_type}</td><td>{entry.country_region||"—"}</td>
    <td>{entry.website_url?<a href={entry.website_url} target="_blank" rel="noopener noreferrer">{entry.website_url}</a>:<span className="empty-cell">لینک سایت هنوز ثبت نشده است</span>}
     {managers.has(role)&&<form className="form-actions" onSubmit={e=>{e.preventDefault();const input=e.currentTarget.elements.namedItem("website") as HTMLInputElement|null;void saveWebsite(entry.id,input?.value??"");}}>
      <input name="website" type="url" inputMode="url" placeholder="نشانی HTTPS پس از بررسی" defaultValue={entry.website_url??""} aria-label={"نشانی سایت "+entry.name}/>
      <button className="button button-quiet" disabled={busy}>ذخیره لینک</button>
      {entry.website_url&&entry.verification_status!=="verified"&&<button type="button" className="button button-primary" disabled={busy} onClick={()=>void verifyWebsite(entry.id)}>تأیید بررسی</button>}
     </form>}
    </td><td>{entry.verification_status==="verified"?"بررسی‌شده":entry.verification_status==="needs_review"?"نیازمند بازبینی":"تأییدنشده"}</td></tr>)}
   {!entries.length&&<tr><td colSpan={5} className="empty-cell">هنوز مرجع رسمی ثبت نشده است؛ هیچ پیوند فرضی نمایش داده نمی‌شود.</td></tr>}
  </tbody></table></div></section></>}
  {message&&<div className="notice" role="status">{message}</div>}
 </main>;
}
