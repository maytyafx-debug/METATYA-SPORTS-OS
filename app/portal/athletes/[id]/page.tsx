import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{id:string}> };
export default async function AthletePublicProfilePage({params}:Props) {
  const {id}=await params;
  const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if(!slug || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db=createSupabaseAdminClient();
  const {data:tenant}=await db.from("sports_tenants").select("id,name").eq("slug",slug).eq("status","active").maybeSingle();
  if(!tenant) notFound();
  const {data:consent}=await db.from("sports_member_public_profiles").select("photo_path,guardian_consent_required,guardian_consent_confirmed")
    .eq("tenant_id",tenant.id).eq("member_id",id).eq("is_public",true).eq("consent_status","approved")
    .or("guardian_consent_required.eq.false,guardian_consent_confirmed.eq.true").maybeSingle();
  if(!consent) notFound();
  const {data:photoData}=consent.photo_path?await db.storage.from("sports-athlete-profiles").createSignedUrl(consent.photo_path,3600):{data:null};\n  const photoUrl=photoData?.signedUrl??null;\n  const {data:member}=await db.from("sports_members").select("id,full_name,sport_type,membership_number,county,created_at")
    .eq("tenant_id",tenant.id).eq("id",id).eq("status","active").maybeSingle();
  if(!member) notFound();
  const [{data:results},{data:honors},{data:athlete}] = await Promise.all([
    db.from("sports_results").select("id,rank,score,category_label,created_at,event_id").eq("tenant_id",tenant.id).eq("member_id",id).eq("is_public",true).eq("approval_status","approved").order("created_at",{ascending:false}),
    db.from("sports_honors").select("id,title,competition_name,achievement_level,achievement_year,achievement_date,medal_type,description,subject_kind,team_name").eq("tenant_id",tenant.id).eq("member_id",id).eq("is_public",true).in("consent_status",["approved","not_required"]).eq("submission_status","approved").order("achievement_date",{ascending:false}),
    db.from("sports_athlete_profiles").select("athlete_code,membership_status,county").eq("tenant_id",tenant.id).eq("member_id",id).maybeSingle(),
    db.from("sports_member_history").select("*").eq("tenant_id",tenant.id).eq("member_id",id).order("created_at",{ascending:false}).limit(30)
  ]);
  const eventIds=[...new Set((results??[]).map(r=>r.event_id).filter(Boolean))];
  const {data:events}=eventIds.length?await db.from("sports_events").select("id,title,event_date").eq("tenant_id",tenant.id).in("id",eventIds):{data:[]};
  const eventMap=new Map((events??[]).map(e=>[e.id,e]));
  const timeline=[...(results??[]).map(r=>({date:r.created_at,label:`نتیجه تأییدشده: ${eventMap.get(r.event_id)?.title??"مسابقه"}`,detail:r.rank? `رتبه ${r.rank}`:r.category_label??"ثبت نتیجه"})),...(honors??[]).map(h=>({date:h.achievement_date??String(h.achievement_year??""),label:h.title,detail:h.achievement_level??h.medal_type??"افتخار ثبت‌شده"}))].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link href="/portal/athletes" className="legacy-admin-link">فهرست ورزشکاران</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>پرونده افتخارات ورزشی</strong><small>ATHLETE CAREER PROFILE</small></span></span></header>
    <section className="legacy-news-section"><span className="legacy-eyebrow">ATHLETE / VERIFIED PUBLIC RECORD</span>{photoUrl&&<img src={photoUrl} alt={`تصویر منتشرشده ${member.full_name}`} style={{width:180,height:180,objectFit:"cover",borderRadius:12}}/>}<h1>{member.full_name}</h1><p>{member.sport_type??"رشته ورزشی"} · {athlete?.county??member.county??"شهرستان ثبت نشده"} · {athlete?.athlete_code? `کد ورزشکار: ${athlete.athlete_code}`:"پرونده عمومی"}</p>
      <div className="legacy-panel"><h2>معرفی و سوابق</h2><p>این پرونده بر اساس اطلاعاتی ساخته شده که برای انتشار عمومی تأیید شده‌اند. جزئیات تکمیلی معرفی و سوابق با تأیید هیئت به این بخش افزوده می‌شود.</p><p>وضعیت عضویت: {athlete?.membership_status??"عضویت فعال"}</p></div>
      <div className="legacy-events-results"><section className="legacy-panel"><h2>نتایج رسمی</h2>{(results??[]).length?(results??[]).map(r=><p key={r.id}>{eventMap.get(r.event_id)?.title??"مسابقه"} · {r.rank? `رتبه ${r.rank}`:"نتیجه ثبت‌شده"} · {r.category_label??""}</p>):<p>نتیجه عمومیِ تأییدشده‌ای ثبت نشده است.</p>}</section>
      <section className="legacy-panel"><h2>افتخارات و مدال‌ها</h2>{(honors??[]).length?(honors??[]).map(h=><article key={h.id}><strong>{h.title}</strong><p>{h.competition_name??""} · {h.achievement_level??h.medal_type??""} · {h.achievement_year??""}</p>{h.description&&<p>{h.description}</p>}</article>):<p>افتخار عمومیِ تأییدشده‌ای ثبت نشده است.</p>}</section></div>
      <section className="legacy-panel"><h2>جدول زمانی پیشرفت و فعالیت ورزشی</h2>{timeline.length?timeline.map((t,i)=><article key={i}><strong>{t.label}</strong><p>{t.detail} · {t.date}</p></article>):<p>پس از انتشار سوابق و نتایج تأییدشده، خط زمانی اینجا ساخته می‌شود.</p>}</section>
      <section className="legacy-panel"><h2>باشگاه و سوابق عضویت</h2><p>سوابق عضویت فقط در صورت ثبت و تأیید انتشار عمومی نمایش داده می‌شود. اطلاعات خصوصی عضویت در این صفحه ارائه نمی‌شود.</p></section>
      <p className="legacy-section-number">تصاویر فقط در صورت وجود مجوز انتشار مستقل نمایش داده می‌شوند.</p><Link className="legacy-text-link" href="/portal">بازگشت به پورتال ←</Link>
    </section></main>;
}
