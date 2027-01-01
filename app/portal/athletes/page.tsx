import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import "../living-legacy.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "مسیر قهرمانان | هیئت ورزش ایلام" };

export default async function PublicAthletesPage() {
  const slug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!slug) notFound();
  const db = createSupabaseAdminClient();
  const { data: tenant } = await db.from("sports_tenants").select("id,name").eq("slug", slug).eq("status","active").maybeSingle();
  if (!tenant) notFound();
  const { data: profiles } = await db.from("sports_member_public_profiles")
    .select("member_id,photo_path").eq("tenant_id",tenant.id).eq("is_public",true).eq("consent_status","approved")
    .or("guardian_consent_required.eq.false,guardian_consent_confirmed.eq.true");
  const ids = (profiles ?? []).map(p => p.member_id);
  const { data: members } = ids.length ? await db.from("sports_members")
    .select("id,full_name,sport_type,membership_number,county").eq("tenant_id",tenant.id).eq("status","active").in("id",ids) : {data:[]};
  const rows = await Promise.all((members ?? []).map(async m => { const path=(profiles ?? []).find(p=>p.member_id===m.id)?.photo_path; const {data}=path?await db.storage.from("sports-athlete-profiles").createSignedUrl(path,1800):{data:null}; return {...m,photoUrl:data?.signedUrl??null}; }));
  return <main className="legacy-portal" dir="rtl">
    <header className="legacy-topline"><Link href="/portal" className="legacy-admin-link">بازگشت به صفحه اصلی</Link><div className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>مسیر قهرمان</strong><small>ATHLETE DIRECTORY</small></span></div></header>
    <section className="legacy-news-section"><span className="legacy-eyebrow">PUBLIC ATHLETE PROFILES</span><h1>چهره‌ها و داستان‌های ورزش ایلام</h1><p>پرونده‌های عمومی فقط با رضایت انتشار تأییدشده نمایش داده می‌شوند. اطلاعات تماس، تاریخ تولد و مدارک هویتی هرگز در این فهرست منتشر نمی‌شود.</p>
      {rows.length ? <div className="legacy-directory-section"><div className="legacy-directory-section public-feed-list">{rows.map(m=><article className="public-feed-card" key={m.id}>{m.photoUrl&&<img src={m.photoUrl} alt={`تصویر منتشرشده ${m.full_name}`} style={{width:"100%",height:180,objectFit:"cover",borderRadius:8}}/>}<strong>{m.full_name}</strong><p>{m.sport_type ?? "رشته ورزشی"} · {m.county ?? "شهرستان ثبت‌نشده"}</p><Link className="legacy-text-link" href={`/portal/athletes/${m.id}`}>مشاهده پرونده ورزشی ←</Link></article>)}</div></div> : <div className="legacy-panel"><h2>پرونده عمومیِ تأییدشده‌ای برای نمایش وجود ندارد.</h2><p>پس از ثبت رضایت انتشار و تأیید مسئول مجاز، پروفایل ورزشکاران در این بخش ظاهر می‌شود.</p></div>}
    </section>
  </main>;
}
