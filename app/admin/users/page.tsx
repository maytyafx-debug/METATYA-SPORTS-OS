"use client";
import {useCallback,useEffect,useState,FormEvent} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
type Role="admin"|"registration_manager"|"content_manager"|"viewer"|"referee"|"coach"|"staff"|"member";
type Row={id:string;user_id:string;email:string;role:Role|"owner";status:string;created_at:string};
type TenantChoice={id:string;slug:string};
type MemberChoice={id:string;full_name:string;sport_type:string|null};
const roles:{value:Role;label:string}[]=[{value:"admin",label:"مدیر ارشد"},{value:"registration_manager",label:"مسئول ثبت‌نام"},{value:"content_manager",label:"مسئول محتوا"},{value:"viewer",label:"ناظر؛ فقط مشاهده"},{value:"referee",label:"داور"},{value:"coach",label:"مربی"},{value:"staff",label:"کارمند"},{value:"member",label:"عضو عادی"}];
const statuses:Record<string,string>={invited:"در انتظار پذیرش دعوت",active:"فعال",suspended:"تعلیق‌شده",left:"لغو دسترسی"};
export default function UsersAccessPage(){
 const router=useRouter();const [tenant,setTenant]=useState("");const [tenants,setTenants]=useState<TenantChoice[]>([]);
 const [self,setSelf]=useState("");const [rows,setRows]=useState<Row[]>([]);const [availableMembers,setAvailableMembers]=useState<MemberChoice[]>([]);
 const [memberId,setMemberId]=useState("");const [email,setEmail]=useState("");const [role,setRole]=useState<Role>("member");
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState("");const [inviteLink,setInviteLink]=useState("");
 const call=useCallback(async(method="GET",body?:unknown)=>{const res=await fetch("/api/sports/tenant-users",{method,headers:{"Content-Type":"application/json","x-tenant-id":tenant},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store"});const data=await res.json();if(!res.ok)throw new Error(data.error||"درخواست ناموفق بود.");return data;},[tenant]);
 const load=useCallback(async()=>{if(tenant){const data=await call();setRows(data.users??[]);setAvailableMembers(data.availableMembers??[]);}else{setRows([]);setAvailableMembers([]);}},[tenant,call]);
 useEffect(()=>{let live=true;(async()=>{try{const sb=createSupabaseBrowserClient();const {data:{user}}=await sb.auth.getUser();if(!user){router.replace("/login");return;}const {data,error}=await sb.from("sports_tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("role","owner").eq("status","active");if(error)throw error;if(!data?.length)throw new Error("این صفحه فقط برای مالک سازمان است.");const ids=[...new Set(data.map(x=>x.tenant_id))];const {data:orgs}=await sb.from("sports_tenants").select("id,slug").in("id",ids);const choices=ids.map(id=>({id,slug:orgs?.find(o=>o.id===id)?.slug??id}));if(live){setSelf(user.id);setTenants(choices);if(choices.length===1)setTenant(choices[0].id);}}catch(e){if(live)setMsg(e instanceof Error?e.message:"دریافت اطلاعات ناموفق بود.");}})();return()=>{live=false;};},[router]);
 useEffect(()=>{void load().catch(e=>setMsg(e.message));},[load]);
 async function invite(e:FormEvent){e.preventDefault();setBusy(true);setMsg("");setInviteLink("");try{const data=await call("POST",{email,role,...(role==="member"?{member_id:memberId}:{})});setEmail("");setMemberId("");await load();setInviteLink(data.inviteSent?"":data.acceptanceUrl??"");setMsg(data.message);}catch(e){setMsg(e instanceof Error?e.message:"دعوت ناموفق بود.");}finally{setBusy(false);}}
 async function change(row:Row,patch:Record<string,string>){setBusy(true);setMsg("");try{await call("PATCH",{id:row.id,...patch});await load();setMsg("تغییر دسترسی و سابقه ممیزی ذخیره شد.");}catch(e){setMsg(e instanceof Error?e.message:"ذخیره تغییر ناموفق بود.");}finally{setBusy(false);}}
 return <main dir="rtl" style={{maxWidth:1180,margin:"0 auto",padding:24,color:"var(--foreground)"}}>
 <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><small>METATYA SPORTS MANAGEMENT OS</small><h1>مدیریت کاربران و سطح دسترسی</h1><p>دعوت، تعیین نقش، تغییر سطح دسترسی و مدیریت وضعیت اعضای سازمان</p></div><Link href="/admin">بازگشت به داشبورد ←</Link></header>
 {tenants.length>1&&<section style={{padding:16,border:"1px solid var(--border)",borderRadius:14,marginTop:18}}><label>سازمان مورد مدیریت<select value={tenant} onChange={e=>setTenant(e.target.value)} style={{display:"block",width:"100%",padding:12,marginTop:8}}><option value="">انتخاب سازمان…</option>{tenants.map(t=><option key={t.id} value={t.id}>{t.slug}</option>)}</select></label></section>}
 <section style={{padding:20,border:"1px solid var(--border)",borderRadius:16,marginTop:20}}><h2>دعوت کاربر</h2><form onSubmit={invite} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
 <label>ایمیل<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} style={{display:"block",width:"100%",padding:12,marginTop:6}}/></label>
 <label>نقش<select value={role} onChange={e=>{setRole(e.target.value as Role);setMemberId("");}} style={{display:"block",width:"100%",padding:12,marginTop:6}}>{roles.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
 {role==="member"&&<label>پرونده ورزشکار<select required value={memberId} onChange={e=>setMemberId(e.target.value)} style={{display:"block",width:"100%",padding:12,marginTop:6}}><option value="">انتخاب پرونده فعال…</option>{availableMembers.map(m=><option key={m.id} value={m.id}>{m.full_name}{m.sport_type?" — "+m.sport_type:""}</option>)}</select></label>}
 <button disabled={busy||!tenant||(role==="member"&&!memberId)} style={{alignSelf:"end",padding:12}}>ارسال دعوت و ثبت عضویت</button></form>
 <p>مالکیت سازمان از این بخش قابل واگذاری نیست. برای نقش عضو، پرونده فعال انتخاب و اتصال حساب همراه دعوت ثبت می‌شود. کاربر موجود باید پس از ورود به حساب خود پیوند پذیرش را باز کند.</p></section>
 {inviteLink&&<section style={{padding:16,border:"1px solid var(--border)",borderRadius:14,marginTop:14}}><strong>پیوند پذیرش برای حساب موجود</strong><p>این پیوند را برای کاربر ارسال کنید:</p><input readOnly value={inviteLink} style={{width:"100%",padding:10}}/><button onClick={()=>{void navigator.clipboard.writeText(inviteLink).then(()=>setMsg("پیوند پذیرش کپی شد."));}} style={{padding:10,marginTop:8}}>کپی پیوند پذیرش</button></section>}
 <section style={{padding:20,border:"1px solid var(--border)",borderRadius:16,marginTop:20}}><h2>اعضای سازمان ({rows.length})</h2><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}><thead><tr>{["ایمیل","نقش","وضعیت","عملیات"].map(x=><th key={x} style={{textAlign:"right",padding:10}}>{x}</th>)}</tr></thead><tbody>
 {rows.map(r=><tr key={r.id}><td style={{padding:10}}>{r.email}</td><td>{r.role==="owner"?"مالک":<select disabled={busy||r.user_id===self||r.status==="left"} value={r.role} onChange={e=>void change(r,{role:e.target.value})}>{roles.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select>}</td><td>{statuses[r.status]??r.status}</td><td style={{padding:10,display:"flex",gap:6,flexWrap:"wrap"}}>{r.status==="active"&&<button disabled={busy||r.role==="owner"} onClick={()=>void change(r,{status:"suspended"})}>تعلیق</button>}{r.status==="suspended"&&<button disabled={busy||r.role==="owner"} onClick={()=>void change(r,{status:"active"})}>رفع تعلیق</button>}{["active","suspended","invited"].includes(r.status)&&<button disabled={busy||r.role==="owner"} onClick={()=>{if(window.confirm("دسترسی این کاربر لغو شود؟"))void change(r,{status:"left"});}}>لغو دسترسی</button>}</td></tr>)}
 {!rows.length&&<tr><td colSpan={4} style={{padding:20}}>عضوی برای نمایش ثبت نشده است.</td></tr>}</tbody></table></div></section>
 {msg&&<p role="status" style={{padding:12,marginTop:16,border:"1px solid var(--border)",borderRadius:10}}>{msg}</p>}
 
 <style jsx global>{`
  main[dir="rtl"]{max-width:1120px!important;padding:clamp(16px,3vw,34px)!important;margin:28px auto!important;background:linear-gradient(145deg,rgba(12,22,25,.98),rgba(7,13,17,.98));border:1px solid rgba(0,255,157,.14);border-radius:28px;box-shadow:0 24px 80px rgba(0,0,0,.28);}
  main[dir="rtl"]>header{padding:8px 4px 24px;border-bottom:1px solid rgba(148,163,184,.16);margin-bottom:8px}
  main[dir="rtl"]>header small{display:inline-flex;padding:7px 11px;border:1px solid rgba(0,255,157,.3);border-radius:999px;color:#00ff9d;letter-spacing:.12em;font-weight:800;font-size:10px}
  main[dir="rtl"]>header h1{font-size:clamp(24px,4vw,34px);line-height:1.4;margin:12px 0 5px;color:#f4f8f7;font-weight:850}
  main[dir="rtl"]>header p{color:#a8b8b5;margin:0;font-size:14px;line-height:1.9}
  main[dir="rtl"]>header a{padding:10px 14px;border:1px solid rgba(0,255,157,.28);border-radius:12px;color:#00e990;text-decoration:none;font-weight:700;background:rgba(0,255,157,.06)}
  main[dir="rtl"]>section{background:linear-gradient(145deg,rgba(20,32,36,.94),rgba(12,21,25,.94));border:1px solid rgba(148,163,184,.18)!important;border-radius:20px!important;padding:clamp(16px,2.5vw,24px)!important;box-shadow:0 12px 32px rgba(0,0,0,.16)}
  main[dir="rtl"] h2{font-size:19px;font-weight:800;color:#f0f7f5;margin:0 0 18px;padding-right:12px;border-right:3px solid #00ff9d}
  main[dir="rtl"] label{display:block;color:#d9e5e1;font-size:13px;font-weight:700;line-height:1.9}
  main[dir="rtl"] input,main[dir="rtl"] select{box-sizing:border-box!important;width:100%;min-height:46px;padding:11px 13px!important;margin-top:7px!important;border:1px solid rgba(148,163,184,.25)!important;border-radius:12px!important;background:#0b1519!important;color:#f2f7f5!important;outline:none;font:inherit;transition:border-color .18s,box-shadow .18s}
  main[dir="rtl"] input:focus,main[dir="rtl"] select:focus{border-color:#00d98a!important;box-shadow:0 0 0 3px rgba(0,255,157,.1)}
  main[dir="rtl"] button{min-height:42px;padding:10px 16px!important;border:1px solid rgba(0,255,157,.35)!important;border-radius:12px!important;background:linear-gradient(135deg,#00d98a,#00a86b)!important;color:#06140f!important;font-weight:800!important;cursor:pointer;transition:transform .18s,filter .18s,opacity .18s}
  main[dir="rtl"] button:hover:not(:disabled){filter:brightness(1.08);transform:translateY(-1px)}
  main[dir="rtl"] button:disabled{opacity:.45;cursor:not-allowed}
  main[dir="rtl"] section p{color:#9fb0ad;font-size:12px;line-height:2;margin:15px 0 0}
  main[dir="rtl"] table{border-collapse:separate!important;border-spacing:0;min-width:680px!important;color:#e5eeeb;font-size:13px}
  main[dir="rtl"] thead th{padding:14px 12px!important;color:#8fe8c2;background:rgba(0,255,157,.06);border-bottom:1px solid rgba(0,255,157,.16)}
  main[dir="rtl"] tbody td{padding:12px!important;border-bottom:1px solid rgba(148,163,184,.12);vertical-align:middle}
  main[dir="rtl"] tbody tr:last-child td{border-bottom:0}
  main[dir="rtl"] tbody select{min-width:150px;margin:0!important}
  main[dir="rtl"]>p[role="status"]{background:rgba(0,255,157,.07);border-color:rgba(0,255,157,.28)!important;color:#baf8dc}
  @media(max-width:640px){main[dir="rtl"]{margin:10px!important;border-radius:19px!important;padding:15px!important}main[dir="rtl"]>header{align-items:flex-start!important}main[dir="rtl"]>header a{font-size:12px}main[dir="rtl"]>section{margin-top:14px!important}main[dir="rtl"] form{grid-template-columns:1fr!important}main[dir="rtl"] table{min-width:620px!important}}
 `}</style>
 </main>;
}
