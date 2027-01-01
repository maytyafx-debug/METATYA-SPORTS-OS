import "../living-legacy.css";
import Link from "next/link";
import {notFound} from "next/navigation";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export const metadata={title:"مرکز نتایج و رکوردهای رسمی | ورزش ایلام"};
export default async function PublicResultsCenter(){
 const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();if(!slug)notFound();
 const db=createSupabaseAdminClient();const {data:tenant}=await db.from("sports_tenants").select("id").eq("slug",slug).eq("status","active").maybeSingle();if(!tenant)notFound();
 const [{data:results},{data:profiles}]=await Promise.all([
  db.from("sports_results").select("id,event_id,member_id,team_id,rank,score,category_label,created_at").eq("tenant_id",tenant.id).eq("is_public",true).eq("approval_status","approved").order("created_at",{ascending:false}).limit(200),
  db.from("sports_member_public_profiles").select("member_id").eq("tenant_id",tenant.id).eq("is_public",true).eq("consent_status","approved").or("guardian_consent_required.eq.false,guardian_consent_confirmed.eq.true")
 ]);
 const rows=results??[],publicIds=(profiles??[]).map(p=>p.member_id);
 const memberIds=[...new Set(rows.map(r=>r.member_id).filter((x):x is string=>!!x&&publicIds.includes(x)))];
 const eventIds=[...new Set(rows.map(r=>r.event_id).filter(Boolean))],teamIds=[...new Set(rows.map(r=>r.team_id).filter(Boolean))];
 const [{data:members},{data:events},{data:teams}]=await Promise.all([
  memberIds.length?db.from("sports_members").select("id,full_name,sport_type").eq("tenant_id",tenant.id).eq("status","active").in("id",memberIds):Promise.resolve({data:[]}),
  eventIds.length?db.from("sports_events").select("id,title,event_date").eq("tenant_id",tenant.id).in("id",eventIds):Promise.resolve({data:[]}),
  teamIds.length?db.from("sports_teams").select("id,name").eq("tenant_id",tenant.id).in("id",teamIds):Promise.resolve({data:[]})
 ]);
 const mm=new Map((members??[]).map(m=>[m.id,m])),em=new Map((events??[]).map(e=>[e.id,e])),tm=new Map((teams??[]).map(t=>[t.id,t]));
 const visible=rows.filter(r=>(r.member_id&&publicIds.includes(r.member_id))||r.team_id);
 return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link href="/portal" className="legacy-admin-link">بازگشت به پورتال</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>مرکز نتایج رسمی</strong><small>OFFICIAL RESULTS & RECORDS</small></span></span></header><section className="legacy-news-section"><span className="legacy-eyebrow">VERIFIED SPORTS RECORDS</span><h1>نتایج و رکوردهای رسمی</h1><p>فقط نتایجی نمایش داده می‌شوند که انتشار عمومی و تأیید رسمی دارند. نام ورزشکار فقط با رضایت انتشار معتبر نمایش داده می‌شود.</p>
 <div className="legacy-panel">{visible.length?visible.map(r=>{const ev=em.get(r.event_id),m=r.member_id?mm.get(r.member_id):null,t=r.team_id?tm.get(r.team_id):null;return <article key={r.id} className="legacy-result-row"><div><strong>{m?.full_name??t?.name??"نتیجه تیمی"}</strong><p>{ev?.title??"رویداد"} · {r.category_label??m?.sport_type??""}</p></div><div><strong>{r.rank? `رتبه ${r.rank}`:"ثبت رسمی"}</strong><small>{r.score??"—"} · {ev?.event_date?new Date(ev.event_date).toLocaleDateString("fa-IR"):""}</small></div></article>}):<p>نتیجه عمومیِ تأییدشده و دارای مجوز نمایش در حال حاضر موجود نیست.</p>}</div></section></main>;
}
