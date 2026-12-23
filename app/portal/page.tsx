import "./public-home.css";
import Link from "next/link";
import PublicSportsFeed from "./public-feed";

export const metadata = {
  title: "هیئت تیراندازی استان ایلام | درگاه عمومی",
  description: "درگاه رسمی معرفی هیئت تیراندازی استان ایلام، اخبار، قهرمانان و اطلاعات عمومی.",
};

const audienceLinks = [
  { number: "01", title: "ورزشکاران", description: "دسترسی به پنل شخصی و پیگیری پرونده و سوابق ثبت‌شده.", href: "/portal/athlete", action: "ورود به پنل ورزشکار" },
  { number: "02", title: "قهرمانان و افتخارات", description: "مرور افتخارات و دستاوردهایی که برای انتشار تأیید شده‌اند.", href: "/hall-of-fame", action: "مشاهده تالار افتخارات" },
  { number: "03", title: "اخبار و اطلاعیه‌ها", description: "پیگیری اطلاعیه‌ها و خبرهای رسمی هیئت استان.", href: "#news", action: "آخرین خبرها" },
  { number: "04", title: "رویدادها و نتایج", description: "مشاهده تقویم عمومی و نتایج تأییدشده رویدادها.", href: "#events", action: "مشاهده رویدادها" },
];

export default function PublicSportsPortalPage() {
  return (
    <main className="public-home" dir="rtl">
      <header className="public-home-header">
        <Link href="/portal" className="public-home-brand" aria-label="صفحه اصلی هیئت تیراندازی ایلام">
          <span className="public-home-mark">ا</span>
          <span><strong>هیئت تیراندازی استان ایلام</strong><small>ILAM SHOOTING FEDERATION</small></span>
        </Link>
        <nav className="public-home-nav" aria-label="منوی اصلی">
          <a href="#about">معرفی هیئت</a>
          <a href="#people">ورزشکاران</a>
          <a href="#honors">افتخارات</a>
          <a href="#news">اخبار</a>
          <a href="#events">رویدادها</a>
          <a href="#contact">ارتباط با ما</a>
        </nav>
        <Link href="/portal/login" className="public-home-login">ورود کاربران</Link>
      </header>

      <section className="public-home-hero" id="home">
        <div className="public-home-hero-copy">
          <span className="public-home-eyebrow">ILAM PROVINCIAL SPORTS BOARD</span>
          <h1>ورزش تیراندازی استان ایلام</h1>
          <p>درگاه رسمی معرفی هیئت، آشنایی با ورزشکاران و قهرمانان، و دسترسی آسان به اخبار و اطلاعات تأییدشده.</p>
          <div className="public-home-actions">
            <a className="public-home-primary" href="#about">آشنایی با هیئت</a>
            <Link className="public-home-secondary" href="/hall-of-fame">دیدن افتخارات</Link>
          </div>
          <div className="public-home-trust">
            <span>اطلاعات رسمی و تأییدشده</span>
            <span>حفظ حریم خصوصی افراد</span>
          </div>
        </div>
        <div className="public-home-visual" role="img" aria-label="نمایی از فضای ورزشی هیئت تیراندازی">
          <div className="public-home-visual-overlay">
            <span>ILAM · IRAN</span>
            <strong>دقت، تمرکز، قهرمانی</strong>
          </div>
        </div>
      </section>

      <section className="public-home-audience" id="people">
        <div className="public-home-section-heading">
          <span className="public-home-eyebrow">QUICK ACCESS</span>
          <h2>از کجا شروع کنید؟</h2>
          <p>مهم‌ترین اطلاعات و خدمات عمومی، بدون منوهای شلوغ و گزینه‌های مدیریتی.</p>
        </div>
        <div className="public-home-card-grid">
          {audienceLinks.map((item) => (
            <article className="public-home-card" key={item.number}>
              <span className="public-home-card-number">{item.number}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <Link href={item.href}>{item.action}<span aria-hidden="true"> ←</span></Link>
            </article>
          ))}
        </div>
      </section>

      <section className="public-home-about" id="about">
        <div>
          <span className="public-home-eyebrow">ABOUT THE FEDERATION</span>
          <h2>معرفی هیئت تیراندازی استان ایلام</h2>
          <p>این درگاه برای اطلاع‌رسانی شفاف و دسترسی ساده ورزشکاران، خانواده‌ها و علاقه‌مندان به اطلاعات عمومی هیئت طراحی شده است. اطلاعات فردی و سوابق اشخاص فقط با رعایت ضوابط رضایت و تأیید منتشر می‌شود.</p>
        </div>
        <div className="public-home-about-note">
          <strong>یک درگاه، اطلاعات قابل اعتماد</strong>
          <span>محتوای عمومی پس از بررسی و تأیید مسئولان مجاز نمایش داده می‌شود.</span>
        </div>
      </section>

      <section className="public-home-feed" id="news">
        <div className="public-home-section-heading">
          <span className="public-home-eyebrow">LATEST UPDATES</span>
          <h2>اخبار و اطلاعیه‌های رسمی</h2>
          <p>آخرین خبرهای منتشرشده از سوی هیئت.</p>
        </div>
        <PublicSportsFeed section="news" />
      </section>

      <section className="public-home-feed public-home-feed-muted" id="events">
        <div className="public-home-section-heading">
          <span className="public-home-eyebrow">PUBLIC CALENDAR</span>
          <h2>رویدادها و نتایج تأییدشده</h2>
          <p>اطلاعات عمومی رویدادها و نتایجی که انتشار آن‌ها تأیید شده است.</p>
        </div>
        <div className="public-home-feed-columns">
          <div><h3>رویدادهای عمومی</h3><PublicSportsFeed section="calendar" /></div>
          <div><h3>نتایج رسمی</h3><PublicSportsFeed section="results" /></div>
        </div>
      </section>

      <section className="public-home-honors" id="honors">
        <div>
          <span className="public-home-eyebrow">HALL OF FAME</span>
          <h2>افتخارآفرینان ورزش ایلام</h2>
          <p>نگاهی به افتخارات و دستاوردهای ثبت‌شده و تأییدشده ورزشکاران استان.</p>
        </div>
        <Link href="/hall-of-fame" className="public-home-primary">ورود به تالار افتخارات</Link>
      </section>

      <footer className="public-home-footer" id="contact">
        <div><strong>هیئت تیراندازی استان ایلام</strong><span>درگاه رسمی اطلاع‌رسانی هیئت</span></div>
        <a href="#home">بازگشت به بالای صفحه ↑</a>
        <Link href="/login?next=%2Fadmin" className="public-home-admin">ورود مدیران</Link>
        <small>POWERED BY METATYA SPORTS OS</small>
      </footer>
    </main>
  );
}
