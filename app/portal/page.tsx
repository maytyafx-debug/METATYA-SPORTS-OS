import "./shooting-hall.css";
import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";
import PublicSportsGallery from "./gallery-feed";
import SiteSearch from "./site-search";
import { createSupabasePublicClient } from "@/lib/supabase/public";
export const metadata={title:"هیئت تیراندازی استان ایلام | پورتال رسمی",description:"پایگاه رسمی اطلاع‌رسانی هیئت تیراندازی استان ایلام"};
const Icon=({children}:{children:React.ReactNode})=><span className="shoot-icon" aria-hidden="true">{children}</span>;
function backgroundContrast(color: string) {
  const hex = color.replace("#", "");
  const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.48
    ? { text: "#17233b", link: "#73551c" }
    : { text: "#f7f8fb", link: "#e6c77e" };
}
export default async function PublicSportsPortalPage(){
  let portalStats: { active_members: number; completed_events: number; active_clubs: number } | null = null;
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (tenantSlug) {
    try {
      const supabase = createSupabasePublicClient();
      const { data, error } = await supabase.rpc("get_public_sports_portal_stats", { p_tenant_slug: tenantSlug });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) {
        portalStats = {
          active_members: Number(row.active_members),
          completed_events: Number(row.completed_events),
          active_clubs: Number(row.active_clubs),
        };
        if (Object.values(portalStats).some((value) => !Number.isSafeInteger(value) || value < 0)) portalStats = null;
      }
    } catch {
      portalStats = null;
    }
  }
  let publicAppearance: { background_color: string; background_image_path: string | null; background_overlay: number } | null = null;
  let publicAppearanceImageUrl: string | null = null;
  if (tenantSlug) {
    try {
      const supabase = createSupabasePublicClient();
      const { data, error } = await supabase.rpc("get_public_sports_tenant_appearance", { p_tenant_slug: tenantSlug });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) {
        publicAppearance = {
          background_color: typeof row.background_color === "string" ? row.background_color : "#0B1730",
          background_image_path: typeof row.background_image_path === "string" ? row.background_image_path : null,
          background_overlay: Number.isInteger(Number(row.background_overlay)) ? Number(row.background_overlay) : 0,
        };
        if (publicAppearance.background_image_path) {
          publicAppearanceImageUrl = supabase.storage.from("sports-public-appearance").getPublicUrl(publicAppearance.background_image_path).data.publicUrl;
        }
      }
    } catch {
      publicAppearance = null;
      publicAppearanceImageUrl = null;
    }
  }
  let publicContacts: { president_phone: string | null; secretary_phone: string | null; telegram_url: string | null; instagram_url: string | null; bale_url: string | null } | null = null;
  if (tenantSlug) {
    try {
      const supabase = createSupabasePublicClient();
      const { data, error } = await supabase.rpc("get_public_sports_tenant_contacts", { p_tenant_slug: tenantSlug });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) publicContacts = row;
    } catch {
      publicContacts = null;
    }
  }
  const selectedBackgroundColor = publicAppearance?.background_color ?? "#0B1730";
  const backgroundText = publicAppearanceImageUrl ? { text: "#f7f8fb", link: "#e6c77e" } : backgroundContrast(selectedBackgroundColor);
  const portalStyle = {
    "--site-bg-color": selectedBackgroundColor,
    "--site-bg-image": publicAppearanceImageUrl ? `url("${publicAppearanceImageUrl}")` : "none",
    "--site-bg-overlay": publicAppearanceImageUrl ? String(Math.min(90, Math.max(35, publicAppearance?.background_overlay ?? 42)) / 100) : "0",
    "--site-copy-color": backgroundText.text,
    "--site-link-color": backgroundText.link,
  } as React.CSSProperties;
  return <main className="public-portal shooting-portal" dir="rtl" style={portalStyle}>
<div className="shooting-topline"><div className="shooting-topline-date"><Icon>▦</Icon> <i/><b>ورزش، نشاط، افتخار</b></div><div className="shooting-social" aria-label="شبکه‌های اجتماعی رسمی"><a href={publicContacts?.telegram_url || "#contact"} target={publicContacts?.telegram_url ? "_blank" : undefined} rel="noopener noreferrer" aria-label="تلگرام">➤</a><a href={publicContacts?.instagram_url || "#contact"} target={publicContacts?.instagram_url ? "_blank" : undefined} rel="noopener noreferrer" aria-label="اینستاگرام">◎</a><a href={publicContacts?.bale_url || "#contact"} target={publicContacts?.bale_url ? "_blank" : undefined} rel="noopener noreferrer" aria-label="بله">●</a></div><div className="shooting-identity"><div><strong>هیئت تیراندازی استان ایلام</strong><small>ILAM SHOOTING FEDERATION</small></div><span className="shooting-logo">♙<b>◉</b></span></div></div>
<header className="shooting-header"><SiteSearch /><nav className="shooting-nav"><a href="#home">صفحه اصلی</a><a href="#news">اخبار و اطلاعیه‌ها</a><a href="#calendar">مسابقات</a><a href="/portal/login">ورود ورزشکاران</a><a href="#education">آموزش و توسعه</a><a href="#gallery">گالری تصاویر</a><a href="#contact">تماس با ما</a></nav><a className="shooting-admin-entry" href="/login?next=%2Fadmin">ورود مدیران</a></header>
<section className="shooting-hero" id="home"><div className="shooting-hero-photo" role="img" aria-label="تصویر مفهومی سالن تیراندازی"><div className="shooting-photo-glow"/><div className="shooting-target-mark"><span/><span/><span/></div></div><div className="shooting-hero-copy"><span className="shooting-kicker">ILAM PROVINCIAL SHOOTING FEDERATION</span><h1>تیراندازی؛ <em>دقت، تمرکز، قهرمانی</em></h1><p>پایگاه جامع اطلاع‌رسانی، مدیریت مسابقات، معرفی قهرمانان و توسعه ورزش تیراندازی استان ایلام</p><a className="shooting-more" href="#about">اطلاعات بیشتر <b>←</b></a></div><a className="shooting-home-pill" href="#home"><Icon>⌂</Icon> صفحه اصلی</a><div className="shooting-slider-dots"><i/><i/><i/></div></section>
<section className="shooting-audience-access" aria-label="دسترسی گروه‌های کاربری">
  <a href="/portal/login" className="shooting-audience-card">
    <strong>ورزشکاران</strong><span>ورود به پنل شخصی، مشاهده پرونده و پیگیری درخواست‌ها</span><small>ورود ورزشکاران ←</small>
  </a>
  <a href="/login?next=%2Fcoach-workspace" className="shooting-audience-card">
    <strong>مربیان</strong><span>ورود به فضای کاری تیم‌ها، برنامه تمرین و حضور و غیاب؛ برای ایجاد حساب با هیئت تماس بگیرید</span><small>ورود مربیان ←</small>
  </a>
  <a href="#contact" className="shooting-audience-card shooting-audience-limited">
    <strong>داوران</strong><span>برای ثبت یا پیگیری پرونده و سوابق داوری، از مسیر ارتباط رسمی با هیئت اقدام کنید.</span><small>ارتباط با هیئت ←</small>
  </a>
</section>
<section className="shooting-content-grid"><aside className="shooting-events"><h2><Icon>▦</Icon> رویدادهای مهم</h2><PublicSportsFeed section="calendar"/><a href="#calendar" className="shooting-all-link">مشاهده همه رویدادها ←</a></aside><div className="shooting-featured"><article className="shooting-feature-card"><span className="shooting-label">نتایج مسابقات</span><div className="shooting-feature-inner"><div className="shooting-trophy-art">🏆<small>1　2　3</small></div><div><h3>نتایج رسمی مسابقات تیراندازی</h3><p>نتایج ورزشکاران پس از تأیید و انتشار رسمی هیئت.</p><a href="#results">مشاهده نتایج ←</a></div></div></article><article className="shooting-feature-card"><span className="shooting-label">اخبار مهم</span><div className="shooting-feature-inner"><div className="shooting-target-art">◎</div><div><h3>تازه‌ترین اخبار هیئت تیراندازی</h3><p>خبرها و برنامه‌های رسمی ورزش تیراندازی استان.</p><a href="#news">مشاهده خبر ←</a></div></div></article></div><aside className="shooting-services"><h2><Icon>★</Icon> خدمات عمومی</h2><a href="/portal/competitions">▦　 ثبت‌نام در مسابقات</a><a href="/portal/facilities">⌖　 رزرو اماکن ورزشی</a><a href="#contact">♧　 مشاوره و ارتباط با هیئت</a><div className="shooting-motto">همراه ورزشکاران ایلام، از آموزش تا افتخار</div></aside></section>
<section className="shooting-stats"><div><Icon>♧</Icon><strong>{portalStats ? portalStats.active_members.toLocaleString("fa-IR") : "—"}</strong><span>ورزشکار عضو فعال</span></div><div><Icon>🏆</Icon><strong>{portalStats ? portalStats.completed_events.toLocaleString("fa-IR") : "—"}</strong><span>مسابقه برگزارشده و منتشرشده</span></div><div><Icon>▥</Icon><strong>{portalStats ? portalStats.active_clubs.toLocaleString("fa-IR") : "—"}</strong><span>باشگاه و مرکز ورزشی منتشرشده</span></div><div className="shooting-stats-name"><strong>هیئت تیراندازی استان ایلام</strong><span>{portalStats ? "آمار بر اساس داده‌های رسمی سازمان" : "آمار رسمی در حال حاضر در دسترس نیست"}</span></div></section>
<section className="shooting-lower-section" id="education"><span className="shooting-kicker">EDUCATION & DEVELOPMENT</span><h2>آموزش و توسعه</h2><p>اطلاع‌رسانی برنامه‌های آموزشی، مسیر رشد ورزشکاران و فعالیت‌های استعدادیابی هیئت تیراندازی استان ایلام از این بخش انجام می‌شود.</p><p>برای مشاهده خدمات و پیگیری پرونده ورزشی، به <Link href="/portal/login">درگاه ورزشکاران</Link> مراجعه کنید.</p></section><section className="shooting-lower-section" id="about"><span className="shooting-kicker">ABOUT THE FEDERATION</span><h2>معرفی هیئت تیراندازی استان ایلام</h2><p>درگاه رسمی اطلاع‌رسانی و خدمات عمومی؛ محتوای سامانه بر اساس اطلاعات تأییدشده منتشر می‌شود.</p></section>
<section className="shooting-lower-section" id="news"><span className="shooting-kicker">LATEST NEWS</span><h2>اخبار و اطلاعیه‌ها</h2><PublicSportsFeed section="news"/></section><section className="shooting-lower-section" id="calendar"><span className="shooting-kicker">COMPETITION CALENDAR</span><h2>مسابقات و تقویم</h2><PublicSportsFeed section="calendar"/></section><section className="shooting-lower-section" id="results"><span className="shooting-kicker">OFFICIAL RESULTS</span><h2>نتایج مسابقات</h2><PublicSportsFeed section="results"/><h3 className="public-gallery-results-heading">تصاویر همین رویدادها</h3><PublicSportsGallery limit={3} initialSection="results"/><a className="shooting-all-link" href="#gallery">مشاهده همه تصاویر ←</a></section><section className="shooting-lower-section" id="honors"><span className="shooting-kicker">HALL OF FAME</span><h2>تالار افتخارات</h2><PublicSportsFeed section="honors"/></section><section className="shooting-lower-section" id="gallery"><span className="shooting-kicker">EVENT GALLERY</span><h2>گالری تصاویر</h2><p>آلبوم‌های رویدادهای مهم، تصاویر مسابقات و مستندات تصویری نتایج رسمی؛ هر تصویر به رویداد مربوط خود متصل است و پس از انتشار مدیر نمایش داده می‌شود.</p><PublicSportsGallery/></section><section className="shooting-lower-section" id="directory"><span className="shooting-kicker">CLUBS & CENTERS</span><h2>باشگاه‌ها و مراکز ورزشی</h2><PublicSportsFeed section="directory"/></section>
<section className="public-registration shooting-registration" id="registration"><div className="public-registration-copy"><span className="shooting-kicker">MEMBERSHIP SERVICES</span><h2>ثبت‌نام و عضویت</h2><p>ارسال درخواست اولیه عضویت؛ ثبت نهایی پس از بررسی و تأیید مسئول مجاز انجام می‌شود.</p></div><RegistrationForm/></section><section className="shooting-lower-section" id="contact"><span className="shooting-kicker">CONTACT THE FEDERATION</span><h2>ارتباط با هیئت</h2><p>راه‌های ارتباطی رسمی هیئت تیراندازی استان ایلام</p><div className="shooting-contact-grid">{publicContacts?.president_phone && <a className="shooting-contact-card" href={`tel:${publicContacts.president_phone.replace(/[^+0-9]/g,"")}`}><strong>رئیس هیئت</strong><span dir="ltr">{publicContacts.president_phone}</span></a>}{publicContacts?.secretary_phone && <a className="shooting-contact-card" href={`tel:${publicContacts.secretary_phone.replace(/[^+0-9]/g,"")}`}><strong>دبیر هیئت</strong><span dir="ltr">{publicContacts.secretary_phone}</span></a>}{publicContacts?.telegram_url && <a className="shooting-contact-card" href={publicContacts.telegram_url} target="_blank" rel="noopener noreferrer"><strong>تلگرام</strong><span>ارتباط در تلگرام ←</span></a>}{publicContacts?.instagram_url && <a className="shooting-contact-card" href={publicContacts.instagram_url} target="_blank" rel="noopener noreferrer"><strong>اینستاگرام</strong><span>صفحه رسمی اینستاگرام ←</span></a>}{publicContacts?.bale_url && <a className="shooting-contact-card" href={publicContacts.bale_url} target="_blank" rel="noopener noreferrer"><strong>بله</strong><span>ارتباط در بله ←</span></a>}</div>{!(publicContacts && Object.values(publicContacts).some(Boolean)) && <p>راه‌های ارتباطی رسمی پس از ثبت و تأیید انتشار در این بخش نمایش داده می‌شوند.</p>}<Link href="/portal/login">ورود به پنل ورزشکاران ←</Link></section><footer className="shooting-footer"><strong>هیئت تیراندازی استان ایلام</strong><span>ILAM SHOOTING FEDERATION · POWERED BY METATYA SPORTS OS</span></footer></main>}
