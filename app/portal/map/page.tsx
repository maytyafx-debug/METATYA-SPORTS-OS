import "../living-legacy.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import CountyExplorer from "./county-explorer";
export const dynamic="force-dynamic";
export const metadata={title:"نقشه ورزشی ایلام | شبکه باشگاه‌ها و مراکز"};
export default async function SportsCountyMapPage(){
 const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();if(!slug)notFound();
 const db=createSupabaseAdminClient();const {data:tenant}=await db.from("sports_tenants").select("id").eq("slug",slug).eq("status","active").maybeSingle();if(!tenant)notFound();
 const [{data:directory},{data:facilities},{data:events}]=await Promise.all([
  db.from("sports_public_directory").select("id,name,entry_type,sport_type,city,public_address,description").eq("tenant_id",tenant.id).eq("is_public",true).order("name"),
  db.from("sports_facilities").select("id,name,facility_type,address,description").eq("tenant_id",tenant.id).eq("is_public",true).eq("status","active").order("name"),
  db.from("sports_events").select("id,title,location,event_date").eq("tenant_id",tenant.id).eq("is_public",true).order("event_date",{ascending:false}).limit(100)
 ]);
 const items=[...(directory??[]).map(x=>({id:x.id,name:x.name,kind:x.entry_type==="club"?"باشگاه":"مرکز ورزشی",sport:x.sport_type,county:x.city,address:x.public_address,description:x.description})),...(facilities??[]).map(x=>({id:x.id,name:x.name,kind:x.facility_type??"مکان ورزشی",sport:null,county:null,address:x.address,description:x.description}))];
 const countyNames=["ایلام","مهران","دهلران","آبدانان","دره‌شهر","سرابله","ایوان","ملکشاهی","بدره","چرداول","سیروان","هلیلان"];
 const counties=[...new Set([...countyNames,...items.map(x=>x.county).filter(Boolean)])];
 const eventRows=(events??[]).map(x=>({id:x.id,title:x.title,location:x.location,date:x.event_date}));
 return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link href="/portal" className="legacy-admin-link">بازگشت به پورتال</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>نقشه ورزشی ایلام</strong><small>ILAM SPORTS NETWORK</small></span></span></header><section className="legacy-news-section"><span className="legacy-eyebrow">COUNTY SPORTS ATLAS</span><h1>ظرفیت ورزشی شهرستان‌ها</h1><p>با انتخاب شهرستان، باشگاه‌ها، مراکز ورزشی و رویدادهای عمومی همان منطقه را ببینید. این نسخه بر اساس داده‌های انتشار‌یافته سامانه کار می‌کند؛ ترسیم مرزهای جغرافیایی دقیق به فایل رسمی GIS استان نیاز دارد.</p><CountyExplorer counties={counties} items={items} events={eventRows}/></section></main>;
}
