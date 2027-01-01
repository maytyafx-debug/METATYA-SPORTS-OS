import "./shooting-hall.css";
import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";
import SiteSearch from "./site-search";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import PublicFederationShowcase, { ShootingTopicRotation } from "./public-federation-showcase";
import PublicSportsGallery from "./gallery-feed";
type PublicBoardMember = { position_title: string; full_name: string; position_rank: number };
export const dynamic = "force-dynamic";
export const metadata={title:"هیئت تیراندازی استان ایلام | پورتال رسمی",description:"پایگاه رسمی اطلاع‌رسانی هیئت تیراندازی استان ایلام"};
const Icon=({children}:{children:React.ReactNode})=><span className="shoot-icon" aria-hidden="true">{children}</span>;
export default async function PublicSportsPortalPage(){
  let portalStats: { active_members: number; completed_events: number; active_clubs: number } | null = null;
  let boardMembers: PublicBoardMember[] = [];
  // This is the Ilam federation portal; retain the shared env override while
  // providing its canonical tenant slug when the site variable is not configured.
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim() || "ilam-shooting";

  try {
    const publicClient = createSupabasePublicClient();
    const { data, error } = await publicClient.rpc("get_public_sports_portal_stats", { p_tenant_slug: tenantSlug });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) throw error ?? new Error("Public portal stats RPC returned no tenant row.");
    portalStats = {
      active_members: Number(row.active_members ?? 0),
      completed_events: Number(row.completed_events ?? 0),
      active_clubs: Number(row.active_clubs ?? 0),
    };
  } catch {
    // The aggregate RPC may be absent on an environment whose migration ledger
    // is behind. Use service-role COUNT queries only; no member-level data leaves
    // the server and every query is constrained to this active tenant.
    try {
      const admin = createSupabaseAdminClient();
      const { data: tenant, error: tenantError } = await admin
        .from("sports_tenants").select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
      if (tenantError || !tenant?.id) throw tenantError ?? new Error("Active public tenant was not found.");
      const [members, events, clubs] = await Promise.all([
        admin.from("sports_members").select("id", { count: "exact", head: true })
          .eq("tenant_id", tenant.id).eq("status", "active"),
        admin.from("sports_events").select("id", { count: "exact", head: true })
          .eq("tenant_id", tenant.id).eq("status", "completed").eq("is_public", true),
        admin.from("sports_public_directory").select("id", { count: "exact", head: true })
          .eq("tenant_id", tenant.id).in("entry_type", ["club", "facility"]).eq("is_public", true),
      ]);
      if (members.error || events.error || clubs.error) throw members.error ?? events.error ?? clubs.error;
      portalStats = {
        active_members: members.count ?? 0,
        completed_events: events.count ?? 0,
        active_clubs: clubs.count ?? 0,
      };
    } catch { portalStats = null; }
  }
  try {
      const publicClient = createSupabasePublicClient();
      const { data, error } = await publicClient.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug });
      if (!error && Array.isArray(data)) boardMembers = data as PublicBoardMember[];
    } catch { boardMembers = []; }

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
  return <main className="public-portal shooting-portal" dir="rtl">
<div className="shooting-topline"><div className="shooting-topline-date"><Icon>▦</Icon> <i/><b>ورزش، نشاط، افتخار</b></div><div className="shooting-social"><a href="#contact">➤</a><a href="#contact">◎</a><a href="#contact">▶</a><a href="#contact">◎</a></div><div className="shooting-identity"><div><strong>هیئت تیراندازی استان ایلام</strong><small>ILAM SHOOTING FEDERATION</small></div><span className="shooting-logo">♙<b>◉</b></span></div></div>
<header className="shooting-header"><SiteSearch /><nav className="shooting-nav"><a href="#home">صفحه اصلی</a><a href="#news">اخبار و اطلاعیه‌ها</a><a href="#calendar">مسابقات</a><a href="/portal/login">ورود ورزشکاران</a><a href="#registration">ثبت‌نام سریع</a><a href="#about">معرفی هیئت</a><a href="#honors">تالار افتخارات</a><a href="#education">آموزش و توسعه</a><a href="#gallery">گالری تصاویر</a><a href="#contact">تماس با ما</a></nav><a className="shooting-admin-entry" href="/login?next=%2Fadmin">ورود مدیران</a></header>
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
<section className="shooting-content-grid"><aside className="shooting-events"><h2><Icon>▦</Icon> رویدادهای مهم</h2><PublicSportsFeed section="calendar"/><a href="#calendar" className="shooting-all-link">مشاهده همه رویدادها ←</a></aside><div className="shooting-featured"><article className="shooting-feature-card"><span className="shooting-label">نتایج مسابقات</span><div className="shooting-feature-inner"><div className="shooting-trophy-art">🏆<small>1　2　3</small></div><div><h3>نتایج رسمی مسابقات تیراندازی</h3><p>نتایج ورزشکاران پس از تأیید و انتشار رسمی هیئت.</p><Link href="/portal/results">مشاهده همه نتایج ←</Link></div></div></article><article className="shooting-feature-card"><span className="shooting-label">اخبار مهم</span><div className="shooting-feature-inner"><div className="shooting-target-art">◎</div><div><h3>تازه‌ترین اخبار هیئت تیراندازی</h3><p>خبرها و برنامه‌های رسمی ورزش تیراندازی استان.</p><a href="#news">مشاهده خبر ←</a></div></div></article></div><aside className="shooting-services"><h2><Icon>★</Icon> خدمات عمومی</h2><a href="/portal/competitions">▦　 ثبت‌نام در مسابقات</a><a href="/portal/facilities">⌖　 رزرو اماکن ورزشی</a><a href="#contact">♧　 مشاوره و ارتباط با هیئت</a><div className="shooting-motto"><ShootingTopicRotation /></div></aside></section>
<section className="shooting-stats"><div><Icon>♧</Icon><strong>{portalStats ? portalStats.active_members.toLocaleString("fa-IR") : "—"}</strong><span>ورزشکار عضو فعال</span></div><div><Icon>🏆</Icon><strong>{portalStats ? portalStats.completed_events.toLocaleString("fa-IR") : "—"}</strong><span>مسابقه برگزارشده و منتشرشده</span></div><div><Icon>▥</Icon><strong>{portalStats ? portalStats.active_clubs.toLocaleString("fa-IR") : "—"}</strong><span>باشگاه و مرکز ورزشی منتشرشده</span></div><div className="shooting-stats-name"><strong>هیئت تیراندازی استان ایلام</strong><span>{portalStats ? "آمار بر اساس داده‌های رسمی سازمان" : "آمار رسمی در حال حاضر در دسترس نیست"}</span></div></section>
<section className="shooting-lower-section" id="education"><span className="shooting-kicker">EDUCATION & DEVELOPMENT</span><h2>آموزش و توسعه</h2><p>اطلاع‌رسانی برنامه‌های آموزشی، مسیر رشد ورزشکاران و فعالیت‌های استعدادیابی هیئت تیراندازی استان ایلام از این بخش انجام می‌شود.</p><p>برای مشاهده خدمات و پیگیری پرونده ورزشی، به <Link href="/portal/login">درگاه ورزشکاران</Link> مراجعه کنید.</p></section><PublicFederationShowcase boardMembers={boardMembers} /><section className="shooting-lower-section federation-gallery" id="gallery"><span className="shooting-kicker">FEDERATION PHOTO GALLERY</span><h2>گالری تصاویر هیئت</h2><p>سه تصویر منتخب از مسابقات تکمیل‌شده و منتشرشده هیئت.</p><PublicSportsGallery limit={3}/></section>
<section className="shooting-lower-section" id="news"><span className="shooting-kicker">LATEST NEWS</span><h2>اخبار و اطلاعیه‌ها</h2><PublicSportsFeed section="news"/></section><section className="shooting-lower-section" id="calendar"><span className="shooting-kicker">COMPETITION CALENDAR</span><h2>مسابقات و تقویم</h2><PublicSportsFeed section="calendar"/></section><section className="shooting-lower-section" id="results"><span className="shooting-kicker">OFFICIAL RESULTS</span><h2>نتایج مسابقات</h2><PublicSportsFeed section="results"/><Link href="/portal/results" className="shooting-all-link">ورود به مرکز نتایج رسمی ←</Link></section><section className="shooting-lower-section" id="directory"><span className="shooting-kicker">CLUBS & CENTERS</span><h2>باشگاه‌ها و مراکز ورزشی</h2><PublicSportsFeed section="directory"/></section>
<section className="public-registration shooting-registration" id="registration"><div className="public-registration-copy"><span className="shooting-kicker">MEMBERSHIP SERVICES</span><h2>ثبت‌نام و عضویت</h2><p>ارسال درخواست اولیه عضویت؛ ثبت نهایی پس از بررسی و تأیید مسئول مجاز انجام می‌شود.</p></div><RegistrationForm/></section><section className="shooting-lower-section" id="contact"><span className="shooting-kicker">CONTACT THE FEDERATION</span><h2>ارتباط با هیئت</h2><p>راه‌های ارتباطی رسمی هیئت تیراندازی استان ایلام</p><div className="shooting-contact-grid">{publicContacts?.president_phone && <a className="shooting-contact-card" href={`tel:${publicContacts.president_phone.replace(/[^+0-9]/g,"")}`}><strong>رئیس هیئت</strong><span dir="ltr">{publicContacts.president_phone}</span></a>}{publicContacts?.secretary_phone && <a className="shooting-contact-card" href={`tel:${publicContacts.secretary_phone.replace(/[^+0-9]/g,"")}`}><strong>دبیر هیئت</strong><span dir="ltr">{publicContacts.secretary_phone}</span></a>}{publicContacts?.telegram_url && <a className="shooting-contact-card" href={publicContacts.telegram_url} target="_blank" rel="noopener noreferrer"><strong>تلگرام</strong><span>ارتباط در تلگرام ←</span></a>}{publicContacts?.instagram_url && <a className="shooting-contact-card" href={publicContacts.instagram_url} target="_blank" rel="noopener noreferrer"><strong>اینستاگرام</strong><span>صفحه رسمی اینستاگرام ←</span></a>}{publicContacts?.bale_url && <a className="shooting-contact-card" href={publicContacts.bale_url} target="_blank" rel="noopener noreferrer"><strong>بله</strong><span>ارتباط در بله ←</span></a>}</div>{!publicContacts && <p>راه‌های ارتباطی رسمی پس از ثبت و تأیید انتشار در این بخش نمایش داده می‌شوند.</p>}<Link href="/portal/login">ورود به پنل ورزشکاران ←</Link></section><footer className="shooting-footer"><strong>هیئت تیراندازی استان ایلام</strong><span>ILAM SHOOTING FEDERATION · POWERED BY METATYA SPORTS OS</span></footer></main>}
