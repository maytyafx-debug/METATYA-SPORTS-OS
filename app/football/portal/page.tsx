import Link from "next/link";
import RegistrationForm from "@/app/portal/registration-form";
import PublicSportsFeed from "@/app/portal/public-feed";

export const metadata = {
  title: "پورتال عمومی فوتبال استان ایلام | METATYA SPORTS OS",
  description: "درگاه رسمی فوتبال استان ایلام؛ اخبار هیئت، مسابقات منتشرشده، نتایج تأییدشده، افتخارات و درخواست عضویت.",
};

const services = [
  { number: "01", title: "اخبار و اطلاعیه‌ها", detail: "اطلاعیه‌های رسمی منتشرشده از سوی هیئت.", href: "#news" },
  { number: "02", title: "تقویم مسابقات", detail: "مسابقات فوتبال منتشرشده و زمان و محل برگزاری.", href: "#calendar" },
  { number: "03", title: "نتایج رسمی", detail: "نتایج تأیید و منتشرشده مسابقات فوتبال.", href: "#results" },
  { number: "04", title: "باشگاه‌ها و مراکز", detail: "باشگاه‌ها و مراکز فوتبال دارای اطلاعات عمومی منتشرشده.", href: "#directory" },
  { number: "05", title: "افتخارات فوتبال", detail: "جام‌ها، مدال‌ها و دستاوردهای تأییدشده فوتبال.", href: "#honors" },
  { number: "06", title: "درخواست عضویت", detail: "ارسال درخواست اولیه برای بررسی توسط مسئولان مجاز.", href: "#registration" },
];

export default function IlamFootballPublicPortalPage() {
  return (
    <main className="public-portal football-public-portal" dir="rtl">
      <a className="public-skip-link" href="#football-main">رفتن به محتوای اصلی</a>
      <header className="public-header football-public-header">
        <Link href="/football/portal" className="public-brand" aria-label="پورتال عمومی فوتبال استان ایلام">
          <span className="public-brand-mark football-brand-mark">⚽</span>
          <span><strong>METATYA</strong><small>ILAM FOOTBALL PORTAL</small></span>
        </Link>
        <nav className="public-nav" aria-label="منوی اصلی پورتال فوتبال">
          <a href="#home">صفحه اصلی</a>
          <a href="#news">اخبار</a>
          <a href="#calendar">مسابقات</a>
          <a href="#results">نتایج</a>
          <a href="#honors">افتخارات</a>
          <a href="#directory">باشگاه‌ها</a>
          <a href="#contact">ارتباط با هیئت</a>
          <details className="public-nav-dropdown">
            <summary>پنل کاربران</summary>
            <div className="public-nav-dropdown-menu">
              <Link href="/portal/login">ورود ورزشکاران</Link>
              <Link href="/login">ورود مدیران</Link>
            </div>
          </details>
        </nav>
      </header>

      <section className="public-hero football-public-hero" id="home" aria-labelledby="football-page-title">
        <div className="public-hero-copy">
          <span className="public-eyebrow">ILAM PROVINCIAL FOOTBALL</span>
          <h1 id="football-page-title">پورتال رسمی فوتبال استان ایلام</h1>
          <p>درگاه اطلاع‌رسانی فوتبال استان؛ دسترسی یکپارچه به خبرهای رسمی، برنامه مسابقات، نتایج تأییدشده، افتخارات و خدمات ورزشکاران و باشگاه‌ها.</p>
          <div className="public-hero-actions">
            <a className="public-primary-action" href="#calendar">مشاهده مسابقات فوتبال</a>
            <a className="public-secondary-action" href="#registration">درخواست عضویت</a>
          </div>
          <div className="public-hero-proof"><span>محتوای عمومی تأیید و منتشرشده</span><span>اطلاعات شخصی فقط در پنل امن</span></div>
        </div>
        <div className="football-hero-visual" role="img" aria-label="طرح گرافیکی زمین فوتبال">
          <div className="football-field-lines"><span className="football-center-circle" /><span className="football-center-line" /><span className="football-goal football-goal-top" /><span className="football-goal football-goal-bottom" /></div>
          <div className="football-hero-ball">⚽</div>
          <div className="football-visual-caption"><strong>FOOTBALL · ILAM</strong><small>PUBLIC SPORTS PORTAL</small></div>
        </div>
      </section>

      <div id="football-main" tabIndex={-1}>
        <section className="public-trust-row" aria-label="اصول پورتال فوتبال">
          <div><strong>اطلاعات رسمی</strong><span>نمایش رویدادها و نتایج منتشرشده</span></div>
          <div><strong>تفکیک رشته</strong><span>نمایش رویدادها و افتخارات فوتبال</span></div>
          <div><strong>حریم خصوصی</strong><span>عدم نمایش پرونده‌های شخصی ورزشکاران</span></div>
        </section>

        <section className="public-section" id="services">
          <div className="public-section-heading">
            <span className="public-eyebrow">FOOTBALL SERVICES</span>
            <h2>خدمات پورتال فوتبال</h2>
            <p>هر بخش به اطلاعات منتشرشده و سرویس‌های مشترک واقعی Sports OS متصل است؛ داده نمایشی یا نتیجه ساختگی در این صفحه قرار نمی‌گیرد.</p>
          </div>
          <div className="public-service-grid">
            {services.map((service) => (
              <a className="public-service-card public-service-link football-service-card" href={service.href} key={service.number}>
                <span>{service.number}</span><h3>{service.title}</h3><p>{service.detail}</p><small>مشاهده بخش ←</small>
              </a>
            ))}
          </div>
        </section>

        <section className="public-updates public-updates-wide" id="news">
          <div className="public-section-heading">
            <span className="public-eyebrow">OFFICIAL NEWS</span>
            <h2>اخبار و اطلاعیه‌های هیئت</h2>
            <p>اطلاعیه‌های عمومی منتشرشده توسط هیئت نمایش داده می‌شوند؛ این بخش تا زمان پشتیبانی برچسب رشته در سامانه انتشار، به‌عنوان اطلاعیه عمومی هیئت معرفی شده است.</p>
          </div>
          <PublicSportsFeed section="news" />
        </section>

        <section className="public-updates public-updates-wide" id="calendar">
          <div className="public-section-heading">
            <span className="public-eyebrow">FOOTBALL FIXTURES</span>
            <h2>تقویم مسابقات فوتبال</h2>
            <p>فقط رویدادهایی نمایش داده می‌شوند که به‌صورت عمومی منتشر شده و رشته آن‌ها فوتبال ثبت شده باشد.</p>
          </div>
          <PublicSportsFeed section="calendar" sportType="فوتبال" />
        </section>

        <section className="public-updates public-updates-wide" id="results">
          <div className="public-section-heading">
            <span className="public-eyebrow">OFFICIAL FOOTBALL RESULTS</span>
            <h2>نتایج تأییدشده فوتبال</h2>
            <p>نتایج عمومی فوتبال پس از تأیید و انتشار رسمی نمایش داده می‌شوند.</p>
          </div>
          <PublicSportsFeed section="results" sportType="فوتبال" />
        </section>

        <section className="public-updates public-updates-wide" id="honors">
          <div className="public-section-heading">
            <span className="public-eyebrow">FOOTBALL HONORS</span>
            <h2>تالار افتخارات فوتبال</h2>
            <p>افتخارات فوتبال فقط با وضعیت انتشار عمومی و رعایت الزامات رضایت و حریم خصوصی نمایش داده می‌شوند.</p>
          </div>
          <PublicSportsFeed section="honors" sportType="فوتبال" />
        </section>

        <section className="public-section" id="directory">
          <div className="public-section-heading">
            <span className="public-eyebrow">FOOTBALL CLUB DIRECTORY</span>
            <h2>باشگاه‌ها و مراکز فوتبال</h2>
            <p>فقط مراکز منتشرشده با رشته فوتبال و اطلاعات تماس عمومی تأییدشده نمایش داده می‌شوند.</p>
          </div>
          <PublicSportsFeed section="directory" sportType="فوتبال" />
        </section>

        <section className="public-registration football-registration" id="registration">
          <div className="public-registration-copy">
            <span className="public-eyebrow">FOOTBALL MEMBERSHIP</span>
            <h2>درخواست عضویت فوتبال</h2>
            <p>این فرم درخواست اولیه عضویت در رشته فوتبال را ثبت می‌کند. عضویت نهایی پس از بررسی و تأیید مسئول مجاز معتبر خواهد بود.</p>
            <ul><li>رشته فوتبال به‌صورت ثابت انتخاب شده است.</li><li>درخواست به سرویس رسمی ثبت درخواست ارسال می‌شود.</li><li>اطلاعات تماس در صفحات عمومی نمایش داده نمی‌شود.</li></ul>
          </div>
          <RegistrationForm fixedSportCode="football" />
        </section>

        <section className="public-tracking" id="athlete-account">
          <div>
            <span className="public-eyebrow">ATHLETE ACCOUNT</span>
            <h2>پنل اختصاصی ورزشکار</h2>
            <p>برای مشاهده پرونده شخصی، پیگیری درخواست و خدمات اختصاصی، ورود امن لازم است.</p>
          </div>
          <div className="public-tracking-actions">
            <Link href="/portal/login" className="public-primary-action">ورود به پنل ورزشکار</Link>
            <span>اطلاعات خصوصی پس از احراز هویت نمایش داده می‌شود.</span>
          </div>
        </section>

        <section className="public-tracking" id="contact">
          <div>
            <span className="public-eyebrow">CONTACT FOOTBALL BOARD</span>
            <h2>ارتباط با هیئت فوتبال</h2>
            <p>نشانی، شماره تماس و راه‌های ارتباطی رسمی پس از ثبت و تأیید توسط هیئت در این بخش منتشر می‌شود. از نمایش اطلاعات تأییدنشده خودداری شده است.</p>
          </div>
          <div className="public-tracking-actions">
            <a className="public-primary-action" href="#registration">ارسال درخواست عضویت</a>
            <Link href="/portal" className="public-secondary-action">بازگشت به درگاه عمومی ورزش استان</Link>
          </div>
        </section>
      </div>

      <footer className="public-footer football-public-footer">
        <Link href="/football/portal" className="public-brand"><span className="public-brand-mark football-brand-mark">⚽</span><span><strong>METATYA SPORTS OS</strong><small>ILAM FOOTBALL PUBLIC PORTAL</small></span></Link>
        <span>پورتال عمومی فوتبال استان ایلام</span>
        <Link href="/login">ورود مسئولان هیئت</Link>
      </footer>
    </main>
  );
}
