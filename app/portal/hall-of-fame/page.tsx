import "../living-legacy.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export const metadata={title:"موزه دیجیتال افتخارات | هیئت ورزش ایلام"};
export default async function DigitalSportsMuseumPage(){
 const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();if(!slug)notFound();
 const db=createSupabaseAdminClient();const {data:tenant}=await db.from("sports_tenants").select("id").eq("slug",slug).eq("status","active").maybeSingle();if(!tenant)notFound();
 const [{data:honors},{data:legends}]=await Promise.all([
  db.from("sports_honors").select("id,title,competition_name,achievement_level,achievement_year,achievement_date,medal_type,description,subject_kind,team_name,recipient_display,image_path").eq("tenant_id",tenant.id).eq("is_public",true).eq("consent_status","approved").eq("submission_status","approved").eq("is_archived",false).order("achievement_date",{ascending:false}),
  db.from("sports_hall_of_fame").select("id,athlete_name,display_title,discipline_name,biography,medal_type,achievement_date,image_url").eq("tenant_id",tenant.id).eq("status","approved").eq("consent_status","approved").order("achievement_date",{ascending:false})
 ]);
 const rows=await Promise.all((honors??[]).map(async x=>{const path=x.image_path;const {data}=path?await db.storage.from("sports-honors").createSignedUrl(path,3600):{data:null};return {...x,imageUrl:data?.signedUrl??null};}));
 const people=await Promise.all((legends??[]).map(async x=>{const {data}=x.image_url?await db.storage.from("sports-honors").createSignedUrl(x.image_url,3600):{data:null};return {...x,imageUrl:data?.signedUrl??null};}));
 const teams=rows.filter(x=>x.subject_kind==="team"||x.team_name),medals=rows.filter(x=>!teams.includes(x)),international=medals.filter(x=>x.achievement_level==="international"||/بین.?الملل|جهانی|آسیا|المپیک|جام جهانی/i.test((x.achievement_level??"")+" "+(x.competition_name??"")));
 return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link className="legacy-admin-link" href="/portal">بازگشت به پورتال</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>موزه دیجیتال افتخارات</strong><small>ILAM SPORTS MUSEUM</small></span></span></header>
 <section className="legacy-news-section"><span className="legacy-eyebrow">THE DIGITAL SPORTS MUSEUM</span><h1>حافظه ماندگار قهرمانی</h1><p>آرشیو افتخارات فردی و تیمی، چهره‌های شاخص و دستاوردهای ثبت‌شده. حضور در رقابت‌ها یا کسب سهمیه، جدا از کسب مدال و عنوان قهرمانی ثبت و روایت می‌شود.</p>
 <div className="legacy-events-results"><article className="legacy-panel"><span className="legacy-eyebrow">01 / TROPHY VAULT</span><h2>گنجینه جام‌ها</h2><p>جام‌ها، کاپ‌ها و افتخارات تیمی تأییدشده.</p>{teams.length?teams.map(x=><article key={x.id}>{x.imageUrl&&<img src={x.imageUrl} alt={x.title} style={{width:"100%",maxWidth:260,maxHeight:180,objectFit:"cover",borderRadius:8}}/>}<strong>{x.title}</strong><p>{x.team_name??x.recipient_display??""} · {x.competition_name??""} · {x.achievement_year??""}</p></article>):<p>هنوز مورد تیمیِ تأییدشده‌ای برای نمایش منتشر نشده است.</p>}</article>
 <article className="legacy-panel"><span className="legacy-eyebrow">02 / MEDAL WALL</span><h2>دیوار مدال‌ها</h2><p>افتخارات استانی، کشوری و بین‌المللی؛ حضور در المپیک، جام جهانی و رقابت‌های آسیایی با عنوان دقیق و مستند.</p>{medals.length?medals.map(x=><article key={x.id}><strong>{x.title}</strong><p>{x.recipient_display??""} · {x.achievement_level??""} · {x.competition_name??""} · {x.achievement_year??""}</p></article>):<p>هنوز مدال یا دستاورد تأییدشده‌ای برای نمایش منتشر نشده است.</p>}</article></div>
 <section className="legacy-panel"><span className="legacy-eyebrow">03 / HALL OF LEGENDS</span><h2>نام‌آوران</h2>{people.length?people.map(x=><article key={x.id}>{x.imageUrl&&<img src={x.imageUrl} alt={x.athlete_name} style={{width:160,height:160,objectFit:"cover",borderRadius:12}}/>}<h3>{x.athlete_name}</h3><strong>{x.display_title??x.discipline_name??""}</strong>{x.biography&&<p>{x.biography}</p>}<p>{x.medal_type??""} · {x.achievement_date??""}</p></article>):<p>پرونده چهره‌های شاخص پس از تأیید و انتشار در این بخش نمایش داده می‌شود.</p>}</section>
 <p className="legacy-section-number">تعداد افتخارات ثبت‌شده: {rows.length.toLocaleString("fa-IR")} · دستاوردهای بین‌المللی: {international.length.toLocaleString("fa-IR")}</p></section></main>;
}
