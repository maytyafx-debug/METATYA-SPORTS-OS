import "../../living-legacy.css";
import Link from "next/link";
import {notFound} from "next/navigation";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
type Props={params:Promise<{id:string}>};
export default async function PublicCompetitionDetail({params}:Props){
 const {id}=await params;const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();if(!slug||!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const db=createSupabaseAdminClient();const {data:tenant}=await db.from("sports_tenants").select("id").eq("slug",slug).eq("status","active").maybeSingle();if(!tenant)notFound();
 const {data:event}=await db.from("sports_events").select("id,title,sport_type,event_date,location,status,registration_opens_at,registration_closes_at,registration_capacity,registration_instructions,registration_fee_amount,registration_fee_currency").eq("tenant_id",tenant.id).eq("id",id).eq("is_public",true).maybeSingle();if(!event)notFound();
 const [{data:results},{data:media}]=await Promise.all([
  db.from("sports_results").select("id,rank,score,category_label,member_id,team_id").eq("tenant_id",tenant.id).eq("event_id",id).eq("is_public",true).eq("approval_status","approved").order("rank"),
  db.from("sports_event_media").select("id,storage_path,caption,alt_text").eq("tenant_id",tenant.id).eq("event_id",id).eq("is_public",true)
 ]);
 const signed=await Promise.all((media??[]).map(async m=>{const {data}=await db.storage.from("sports-event-gallery").createSignedUrl(m.storage_path,3600);return {...m,url:data?.signedUrl??null};}));
 const now=Date.now(),opens=!event.registration_opens_at||Date.parse(event.registration_opens_at)<=now,closes=!event.registration_closes_at||Date.parse(event.registration_closes_at)>=now;
 const registration=opens&&closes?"ثبت‌نام در بازه زمانی اعلام‌شده":event.registration_opens_at&&Date.parse(event.registration_opens_at)>now?"ثبت‌نام هنوز آغاز نشده":"مهلت ثبت‌نام پایان یافته";
 return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link className="legacy-admin-link" href="/portal/competitions">فهرست مسابقات</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>پرونده مسابقه</strong><small>OFFICIAL EVENT PAGE</small></span></span></header>
 <section className="legacy-news-section"><span className="legacy-eyebrow">OFFICIAL COMPETITION</span><h1>{event.title}</h1><p>{event.sport_type??"رشته ورزشی"} · {event.event_date?new Date(event.event_date).toLocaleString("fa-IR"):"زمان اعلام نشده"} · {event.location??"محل اعلام نشده"}</p>
 <div className="legacy-events-results"><article className="legacy-panel"><h2>اطلاعات رویداد</h2><p>وضعیت: {event.status}</p><p>وضعیت ثبت‌نام: {registration}</p><p>ظرفیت: {event.registration_capacity??"اعلام نشده"}</p><p>هزینه: {event.registration_fee_amount!=null?event.registration_fee_amount.toLocaleString("fa-IR")+" "+(event.registration_fee_currency??""):"اعلام نشده"}</p>{event.registration_instructions&&<p>{event.registration_instructions}</p>}</article>
 <article className="legacy-panel"><h2>نتایج رسمی</h2>{(results??[]).length?(results??[]).map((r,i)=><p key={r.id}>{r.category_label??"رده مسابقه"} · {r.rank? "رتبه "+r.rank:"نتیجه"} · {r.score??"—"}</p>):<p>نتایج پس از تأیید رسمی در این صفحه منتشر می‌شوند.</p>}</article></div>
 <section className="legacy-panel"><h2>تصاویر مسابقه</h2>{signed.filter(x=>x.url).length?signed.filter(x=>x.url).map(m=><figure key={m.id}><img src={m.url!} alt={m.alt_text} style={{width:"100%",maxWidth:720,height:"auto",borderRadius:8}}/><figcaption>{m.caption??m.alt_text}</figcaption></figure>):<p>تصویر عمومیِ تأییدشده‌ای برای این رویداد منتشر نشده است.</p>}</section>
 <section className="legacy-panel"><h2>اخبار مرتبط</h2><p>اخبار مرتبط با رویداد پس از اتصال شناسه رویداد به محتوای خبری در این بخش نمایش داده می‌شوند.</p></section>
 <Link className="legacy-text-link" href="/portal/competitions">بازگشت به آرشیو مسابقات ←</Link></section></main>;
}
