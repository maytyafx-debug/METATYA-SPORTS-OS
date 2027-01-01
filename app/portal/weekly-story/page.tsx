import "../living-legacy.css";
import Link from "next/link";
import {notFound} from "next/navigation";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export const metadata={title:"روایت تصویری هفته | ورزش ایلام"};
export default async function WeeklyVisualStory(){
 const slug=process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();if(!slug)notFound();
 const db=createSupabaseAdminClient();const {data:tenant}=await db.from("sports_tenants").select("id").eq("slug",slug).eq("status","active").maybeSingle();if(!tenant)notFound();
 const now=new Date().toISOString();
 const {data:story}=await db.from("sports_public_announcements").select("id,title,summary,body,image_path,published_at,category").eq("tenant_id",tenant.id).eq("is_public",true).not("published_at","is",null).or(`starts_at.is.null,starts_at.lte.${now}`).or(`expires_at.is.null,expires_at.gt.${now}`).order("published_at",{ascending:false}).limit(1).maybeSingle();
 if(!story)return <main className="legacy-portal" dir="rtl"><section className="legacy-news-section"><span className="legacy-eyebrow">WEEKLY VISUAL STORY</span><h1>روایت تصویری هفته</h1><p>هنوز روایت عمومیِ منتشرشده‌ای برای این هفته ثبت نشده است.</p><Link href="/portal">بازگشت به پورتال ←</Link></section></main>;
 const {data:image}=story.image_path?await db.storage.from("sports-announcement-images").createSignedUrl(story.image_path,3600):{data:null};
 return <main className="legacy-portal" dir="rtl"><header className="legacy-topline"><Link href="/portal" className="legacy-admin-link">بازگشت به پورتال</Link><span className="legacy-brand"><span className="legacy-brand-mark">IL</span><span><strong>روایت تصویری هفته</strong><small>WEEKLY SPORTS STORY</small></span></span></header><section className="legacy-news-section"><span className="legacy-eyebrow">THE WEEK IN ILAM SPORTS</span><h1>{story.title}</h1>{story.published_at&&<p>{new Date(story.published_at).toLocaleDateString("fa-IR")}</p>}{image?.signedUrl&&<img src={image.signedUrl} alt={story.title} style={{width:"100%",maxHeight:520,objectFit:"cover",borderRadius:12}}/>}{story.summary&&<h2>{story.summary}</h2>}<article className="legacy-panel"><p style={{whiteSpace:"pre-wrap",lineHeight:2.2}}>{story.body??story.summary??"شرح روایت در دسترس نیست."}</p></article><p className="legacy-section-number">این روایت از محتوای رسمی منتشرشده هیئت انتخاب شده است.</p></section></main>;
}
