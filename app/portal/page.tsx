import "./shooting-hall.css";
import "./living-legacy.css";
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
export const metadata = {
  title: "هیئت تیراندازی استان ایلام | پورتال رسمی",
  description: "روایت ورزش، رویدادها و افتخارات هیئت تیراندازی استان ایلام",
};

export default async function PublicSportsPortalPage() {
  let portalStats: { active_members: number; completed_events: number; active_clubs: number } | null = null;
  let boardMembers: PublicBoardMember[] = [];
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();

  if (tenantSlug) {
    try {
      // Aggregate-only counts: no member records or personal data are exposed.
      const admin = createSupabaseAdminClient();
      const { data: tenant } = await admin.from("sports_tenants").select("id")
        .eq("slug", tenantSlug).eq("status", "active").maybeSingle();
      if (tenant?.id) {
        const [members, events, directory] = await Promise.all([
          admin.from("sports_members").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("status", "active"),
          admin.from("sports_events").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("status", "completed").eq("is_public", true),
          admin.from("sports_public_directory").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("is_public", true),
        ]);
        if (!members.error && !events.error && !directory.error) {
          portalStats = {
            active_members: members.count ?? 0,
            completed_events: events.count ?? 0,
            active_clubs: directory.count ?? 0,
          };
        }
      }
    } catch { portalStats = null; }
    try {
      const publicClient = createSupabasePublicClient();
      const { data, error } = await publicClient.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug });
      if (!error && Array.isArray(data)) boardMembers = data as PublicBoardMember[];
    } catch { boardMembers = []; }
  }

  let publicContacts: {
    president_phone: string | null; secretary_phone: string | null;
    telegram_url: string | null; instagram_url: string | null; bale_url: string | null;
  } | null = null;
  if (tenantSlug) {
    try {
      const supabase = createSupabasePublicClient();
      const { data, error } = await supabase.rpc("get_public_sports_tenant_contacts", { p_tenant_slug: tenantSlug });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) publicContacts = row;
    } catch { publicContacts = null; }
  }

  return (
    <main className="public-portal shooting-portal legacy-portal" dir="rtl" id="home">
      <div className="legacy-topline">
        <div className="legacy-brand">
          <span className="legacy-brand-mark">IL</span>
          <span><strong>هیئت تیراندازی استان ایلام</strong><small>ILAM SHOOTING FEDERATION</small></span>
        </div>
        <div className="legacy-topline-note"><span>ورزش، نشاط، افتخار</span><i /> درگاه رسمی ورزش استان</div>
      </div>

      <header className="legacy-header">
        <SiteSearch />
        <nav className="legacy-nav" aria-label="منوی اصلی">
          <a href="#home">خانه</a><a href="/portal/weekly-story">روایت تصویری هفته</a><a href="#news">اخبار</a><a href="#calendar">مسابقات</a>
          <a href="#results">نتایج</a><a href="#honors">افتخارات</a><a href="#gallery">گالری</a>
          <a href="#directory">باشگاه‌ها</a><a href="#athlete-path">مسیر قهرمان</a><a href="#museum">موزه افتخارات</a><a href="#county-map">نقشه استان</a><a href="#registration">ثبت‌نام</a>
        </nav>
        <Link className="legacy-admin-link" href="/login?next=%2Fadmin">ورود مدیران</Link>
      </header>

      <section className="legacy-hero">
        <div className="legacy-hero-art" aria-hidden="true">
          <div className="legacy-contours" />
          <div className="legacy-rings"><i /><i /><i /><i /></div>
          <span className="legacy-hero-index">ILAM / 01</span>
          <span className="legacy-hero-caption">THE LIVING LEGACY</span>
        </div>
        <div className="legacy-hero-copy">
          <span className="legacy-eyebrow">ILAM PROVINCIAL SPORTS JOURNAL</span>
          <h1>ایلام؛<br /><em>روایت تلاش، افتخار و قهرمانی</em></h1>
          <p>خانه خبرها، مسابقات، قهرمانان و خاطره‌های ماندگار ورزش استان؛ یک روایت زنده از امروز ورزش ایلام و فردای آن.</p>
          <div className="legacy-hero-actions">
            <a href="#news" className="legacy-primary-action">آخرین خبرها <b>←</b></a>
            <a href="#honors" className="legacy-secondary-action">ورود به تالار افتخارات</a>
          </div>
        </div>
        <div className="legacy-hero-bottom"><span>SPORT · COMMUNITY · EXCELLENCE</span><span>01 — 04</span></div>
      </section>

      <section className="legacy-news-section" id="news">
        <div className="legacy-section-heading">
          <div><span className="legacy-eyebrow">THE LATEST STORIES</span><h2>نبض ورزش ایلام</h2><p>خبرها و اطلاعیه‌های رسمی؛ تازه‌ترین روایت‌های هیئت در یک نگاه.</p></div>
          <span className="legacy-section-number">01 / NEWS</span>
        </div>
        <PublicSportsFeed section="news" />
      </section>

      <section className="legacy-feature-band" id="weekly-story"><div><span className="legacy-eyebrow">THE WEEK IN ILAM SPORTS</span><h2>روایت تصویری هفته</h2><p>هر هفته یک روایت منتخب از محتوای رسمی و منتشرشده هیئت؛ خبر، تصویر و داستانی از ورزش استان.</p></div><Link href="/portal/weekly-story" className="legacy-primary-action">خواندن روایت این هفته ←</Link></section>

      <section className="legacy-stats" aria-label="آمار رسمی هیئت">
        <div><span>01</span><strong>{portalStats ? portalStats.active_members.toLocaleString("fa-IR") : "—"}</strong><small>ورزشکار عضو فعال</small></div>
        <div><span>02</span><strong>{portalStats ? portalStats.completed_events.toLocaleString("fa-IR") : "—"}</strong><small>مسابقه برگزارشده و منتشرشده</small></div>
        <div><span>03</span><strong>{portalStats ? portalStats.active_clubs.toLocaleString("fa-IR") : "—"}</strong><small>باشگاه و مرکز منتشرشده</small></div>
        <div className="legacy-stats-note"><strong>آمار شفاف، ورزش قابل پیگیری</strong><small>{portalStats ? "بر پایه اطلاعات رسمی سازمان" : "آمار رسمی در حال حاضر در دسترس نیست"}</small></div>
      </section>

      <section className="legacy-events-results">
        <article className="legacy-panel legacy-calendar" id="calendar">
          <div className="legacy-panel-heading"><div><span className="legacy-eyebrow">UPCOMING & COMPLETED</span><h2>تقویم مسابقات</h2></div><span className="legacy-icon">◷</span></div>
          <PublicSportsFeed section="calendar" />
          <Link href="/portal/competitions" className="legacy-text-link">مشاهده رویدادها و خدمات مسابقات ←</Link>
        </article>
        <article className="legacy-panel legacy-results" id="results">
          <div className="legacy-panel-heading"><div><span className="legacy-eyebrow">OFFICIAL RECORDS</span><h2>نتایج رسمی</h2></div><span className="legacy-icon">✧</span></div>
          <PublicSportsFeed section="results" /><Link href="/portal/results" className="legacy-text-link">ورود به مرکز نتایج و رکوردهای رسمی ←</Link>
        </article>
      </section>

      <section className="legacy-honors-intro">
        <span className="legacy-eyebrow">ILAM HALL OF LEGENDS</span>
        <h2>میراثی که زنده می‌ماند</h2>
        <p>قهرمانان، مدال‌ها و لحظه‌هایی که بخشی از حافظه ورزشی ایلام شده‌اند.</p>
      </section>
      <PublicFederationShowcase boardMembers={boardMembers} />

      <section className="legacy-feature-band" id="athlete-path"><div><span className="legacy-eyebrow">THE ATHLETE JOURNEY</span><h2>قهرمان فقط یک نام در خبر نیست</h2><p>پرونده‌های افتخارات، نتایج رسمی و مسیر پیشرفت ورزشکاران؛ فقط برای پروفایل‌های دارای مجوز انتشار.</p></div><Link href="/portal/athletes" className="legacy-primary-action">ورود به مسیر قهرمانان ←</Link></section>

      <section className="legacy-feature-band" id="museum"><div><span className="legacy-eyebrow">DIGITAL SPORTS MUSEUM</span><h2>موزه دیجیتال افتخارات</h2><p>گنجینه جام‌ها، دیوار مدال‌ها و نام‌آوران ورزش استان در یک آرشیو ماندگار.</p></div><Link href="/portal/hall-of-fame" className="legacy-primary-action">بازدید از موزه ←</Link></section>

      <section className="legacy-gallery-section" id="gallery">
        <div className="legacy-section-heading">
          <div><span className="legacy-eyebrow">THE VISUAL ARCHIVE</span><h2>قاب‌های ماندگار</h2><p>تصاویر رسمی رویدادها و مسابقات منتشرشده هیئت.</p></div>
          <span className="legacy-section-number">02 / GALLERY</span>
        </div>
        <PublicSportsGallery limit={6} />
      </section>

      <section className="legacy-directory-section" id="directory">
        <div className="legacy-section-heading">
          <div><span className="legacy-eyebrow">SPORTS NETWORK</span><h2>شبکه باشگاه‌ها و مراکز</h2><p>مراکز و ظرفیت‌های ورزشی منتشرشده در استان ایلام.</p></div>
          <span className="legacy-section-number">03 / DIRECTORY</span>
        </div>
        <PublicSportsFeed section="directory" />
      </section>

      <section className="legacy-feature-band" id="county-map"><div><span className="legacy-eyebrow">ILAM SPORTS ATLAS</span><h2>نقشه ورزشی استان</h2><p>کشف باشگاه‌ها، مراکز ورزشی و رویدادهای منتشرشده در شهرستان‌های ایلام.</p></div><Link href="/portal/map" className="legacy-primary-action">کاوش نقشه شهرستان‌ها ←</Link></section>

      <section className="legacy-education-band" id="education">
        <div><span className="legacy-eyebrow">EDUCATION & DEVELOPMENT</span><strong>یادگیری، استعدادیابی و رشد ورزشی</strong></div>
        <p>برنامه‌های آموزشی، اطلاع‌رسانی مسیر رشد و فعالیت‌های توسعه ورزش در کنار خدمات رسمی هیئت.</p>
      </section>

      <section className="legacy-service-band">
        <div><span className="legacy-eyebrow">YOUR NEXT STEP</span><h2>مسیر ورزشی تو از اینجا آغاز می‌شود</h2><p>درخواست عضویت، پیگیری پرونده و دسترسی به خدمات عمومی هیئت.</p></div>
        <div className="legacy-service-actions"><Link href="/portal/login">ورود ورزشکاران ←</Link><a href="#registration">ثبت‌نام سریع ←</a><Link href="/portal/facilities">باشگاه‌ها و اماکن ←</Link></div>
      </section>

      <section className="legacy-registration" id="registration">
        <div className="legacy-registration-copy"><span className="legacy-eyebrow">MEMBERSHIP SERVICES</span><h2>ثبت‌نام و عضویت</h2><p>ارسال درخواست اولیه عضویت؛ ثبت نهایی پس از بررسی و تأیید مسئول مجاز انجام می‌شود.</p><div className="legacy-topic"><ShootingTopicRotation /></div></div>
        <RegistrationForm />
      </section>

      <section className="legacy-about-contact" id="contact">
        <div className="legacy-about-copy"><span className="legacy-eyebrow">ABOUT THE FEDERATION</span><h2>هیئت تیراندازی استان ایلام</h2><p>ساختار، مسئولیت‌ها و راه‌های ارتباطی رسمی؛ با اطلاعاتی که برای انتشار عمومی تأیید شده‌اند.</p><Link href="/portal/login">درگاه ورزشکاران ←</Link></div>
        <div className="legacy-contact-list">
          {publicContacts?.president_phone && <a href={`tel:${publicContacts.president_phone.replace(/[^+0-9]/g, "")}`}><small>رئیس هیئت</small><strong dir="ltr">{publicContacts.president_phone}</strong></a>}
          {publicContacts?.secretary_phone && <a href={`tel:${publicContacts.secretary_phone.replace(/[^+0-9]/g, "")}`}><small>دبیر هیئت</small><strong dir="ltr">{publicContacts.secretary_phone}</strong></a>}
          {publicContacts?.telegram_url && <a href={publicContacts.telegram_url} target="_blank" rel="noopener noreferrer"><small>شبکه اجتماعی</small><strong>تلگرام ←</strong></a>}
          {publicContacts?.instagram_url && <a href={publicContacts.instagram_url} target="_blank" rel="noopener noreferrer"><small>شبکه اجتماعی</small><strong>اینستاگرام ←</strong></a>}
          {publicContacts?.bale_url && <a href={publicContacts.bale_url} target="_blank" rel="noopener noreferrer"><small>شبکه اجتماعی</small><strong>بله ←</strong></a>}
          {!publicContacts && <p>راه‌های ارتباطی رسمی پس از ثبت و تأیید انتشار در این بخش نمایش داده می‌شوند.</p>}
        </div>
      </section>

      <footer className="legacy-footer">
        <div><strong>ILAM / SPORTS</strong><span>هیئت تیراندازی استان ایلام</span></div>
        <small>ILAM SHOOTING FEDERATION · POWERED BY METATYA SPORTS OS</small>
        <a href="#home">بازگشت به بالا ↑</a>
      </footer>
    </main>
  );
}
