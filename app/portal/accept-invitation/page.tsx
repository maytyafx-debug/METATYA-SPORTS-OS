"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useSearchParams,useRouter} from "next/navigation";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
export default function AcceptInvitationPage(){
 const params=useSearchParams(),router=useRouter();const tenant=params.get("tenant")??"";
 const [state,setState]=useState("در حال بررسی دعوت…");
 const [busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;(async()=>{try{const sb=createSupabaseBrowserClient();const {data:{user}}=await sb.auth.getUser();if(!user){setState("برای پذیرش دعوت ابتدا وارد حساب کاربری شوید.");return;}if(!tenant){setState("شناسه سازمان در پیوند دعوت موجود نیست.");return;}if(live)setState("دعوت آماده پذیرش است.");}catch{if(live)setState("بررسی حساب ناموفق بود.");}})();return()=>{live=false;};},[tenant]);
 async function accept(){setBusy(true);setState("");try{const res=await fetch("/api/sports/tenant-users/accept",{method:"POST",headers:{"Content-Type":"application/json","x-tenant-id":tenant},cache:"no-store"});const data=await res.json();if(!res.ok)throw new Error(data.error||"پذیرش دعوت ناموفق بود.");setState("عضویت سازمانی با موفقیت فعال شد. نقش: "+data.role);setTimeout(()=>router.replace("/admin"),1200);}catch(e){setState(e instanceof Error?e.message:"پذیرش دعوت ناموفق بود.");}finally{setBusy(false);}}
 return <main dir="rtl" style={{maxWidth:560,margin:"12vh auto",padding:28,border:"1px solid var(--border)",borderRadius:18}}><small>METATYA SPORTS OS</small><h1>پذیرش دعوت سازمانی</h1><p>{state}</p><button onClick={()=>void accept()} disabled={busy||!tenant} style={{padding:"12px 20px"}}>{busy?"در حال فعال‌سازی…":"پذیرش دعوت و فعال‌سازی عضویت"}</button><p><Link href="/portal">بازگشت به درگاه عمومی</Link></p></main>;
}
