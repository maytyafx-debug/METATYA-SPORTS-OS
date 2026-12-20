import type { ReactNode } from "react";
import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";

export const metadata = {
  title: "هیئت تیراندازی استان ایلام | پورتال رسمی",
  description: "پایگاه رسمی اطلاع‌رسانی، مسابقات، نتایج و خدمات ورزشکاران هیئت تیراندازی استان ایلام",
};

const shortcuts: Array<[string, string, string]> = [
  ["◎", "ثبت‌نام و عضویت", "#registration"],
  ["⌂", "معرفی هیئت", "#about"],
  ["▤", "اخبار و اطلاعیه‌ها", "#news"],
  ["♙", "پنل ورزشکاران", "/portal/athlete"],
  ["▦", "مسابقات", "/portal/competitions"],
  ["⌖", "اماکن ورزشی", "/portal/facilities"],
  ["♜", "تالار افتخارات", "/hall-of-fame"],
];

function Icon({ children }: { children: ReactNode }) {
  return <span className="shoot-icon" aria-hidden="true">{children}</span>;
}

export default function PublicSportsPortalPage() {
  return (
    <main className="public-portal shooting-portal" dir="rtl">
      <a className="public-skip-link" href="#main-content">رفتن به محتوای اصلی</a>

      <div className="shooting-topline">
        <div className="shooting-topline-date"><Icon>▦</Icon><i /><b>ورزش، نشاط، افتخار</b></div>
        <div className="shooting-identity">
          <div>
            <strong>هیئت تیراندازی استان ایلام</strong>
            <small>ILAM SHOOTING FEDERATION</small>
          </div>
          <img className="shooting-logo-image" src="/ilam-shooting-mark.svg" alt="نشان هیئت تیراندازی استان ایلام" width="68" height="68" />
        </div>
      </div>

      <header className="shooting-header">
        <a className="shooting-search" href="#news" aria-label="رفتن به اخبار و اطلاعیه‌ها">
          <span>⌕</span><span>جستجو در اخبار و اطلاعیه‌ها</span>
        </a>
        <nav className="shooting-nav" aria-label="ناوبری اصلی هیئت تیراندازی">
          <a href="#home">صفحه اصلی</a>
          <a href="#news">اخبار و اطلاعیه‌ها</a>
          <a href="#calendar">مسابقات</a>
          <a href="#results">نتایج</a>
          <Link href="/hall-of-fame">تالار افتخارات</Link>
          <Link href="/portal/athlete">ورزشکاران</Link>
          <Link href="/login">ورود مدیران</Link>
        </nav>
      </header>

      <section className="shooting-hero" id="home" aria-labelledby="shooting-title">
        <div className="shooting-hero-photo" role="img" aria-label="نمای مفهومی هدف تیراندازی">
          <div className="shooting-photo-glow" />
          <div className="shooting-target-mark"><span /><span /><span /></div>
        </div>
        <div className="shooting-hero-copy">
          <span className="shooting-kicker">ILAM PROVINCIAL SHOOTING FEDERATION</span>
          <h1 id="shooting-title">تیراندازی؛ <em>دقت، تمرکز، قهرمانی</em></h1>
          <p>درگاه رسمی اطلاع‌رسانی، مدیریت مسابقات، انتشار نتایج تأییدشده و ارائه خدمات ورزشکاران هیئت تیراندازی استان ایلام.</p>
          <a className="shooting-more" href="#about">آشنایی با هیئت <b>←</b></a>
        </div>
        <a className="shooting-home-pill" href="#home"><Icon>⌂</Icon> صفحه اصلی</a>
        <div className="shooting-slider-dots" aria-hidden="true"><i /><i /><i /></div>
      </section>

      <nav className="shooting-shortcuts" aria-label="دسترسی سریع">
        {shortcuts.map(([icon, title, href]) => (
          <a className="shooting-shortcut" href={href} key={title}>
            <Icon>{icon}</Icon><strong>{title}</strong>
          </a>
        ))}
      </nav>

      <div id="main-content" tabIndex={-1}>
        <section className="shooting-content-grid" aria-label="رویدادها و خدمات">
          <aside className="shooting-events">
            <h2><Icon>▦</Icon> رویدادهای منتشرشده</h2>
            <PublicSportsFeed section="calendar" />
            <a href="#calendar" className="shooting-all-link">مشاهده تقویم کامل ←</a>
          </aside>

          <div className="shooting-featured">
            <article className="shooting-feature-card">
              <span className="shooting-label">نتایج رسمی</span>
              <div className="shooting-feature-inner">
                <div className="shooting-trophy-art" aria-hidden="true">🏆<small>نتایج</small></div>
                <div>
                  <h3>نتایج مسابقات تیراندازی</h3>
                  <p>نتایج پس از تکمیل رویداد و انتشار رسمی هیئت در دسترس قرار می‌گیرند.</p>
                  <a href="#results">مشاهده نتایج ←</a>
                </div>
              </div>
            </article>
            <article className="shooting-feature-card">
              <span className="shooting-label">اطلاع‌رسانی رسمی</span>
              <div className="shooting-feature-inner">
                <div className="shooting-target-art" aria-hidden="true">◎</div>
                <div>
                  <h3>اخبار هیئت تیراندازی</h3>
                  <p>خبرها و اطلاعیه‌های تأییدشده در این بخش نمایش داده می‌شوند.</p>
                  <a href="#news">مشاهده اخبار ←</a>
                </div>
              </div>
            </article>
          </div>

          <aside className="shooting-services">
            <h2><Icon>★</Icon> خدمات عمومی</h2>
            <Link href="/portal/competitions">▦　 ثبت‌نام مسابقات</Link>
            <Link href="/portal/facilities">⌖　 اماکن و رزرو</Link>
            <Link href="/portal/login">♙　 پنل ورزشکاران</Link>
            <Link href="#registration">♧　 درخواست عضویت</Link>
            <div className="shooting-motto">با قانون معامله کن، نه با هیجان</div>
          </aside>
        </section>

        <section className="shooting-stats" aria-label="آمار رسمی">
          <div><Icon>♧</Icon><strong>—</strong><span>ورزشکار عضو</span></div>
          <div><Icon>🏆</Icon><strong>—</strong><span>مسابقه برگزارشده</span></div>
          <div><Icon>▥</Icon><strong>—</strong><span>باشگاه فعال</span></div>
          <div className="shooting-stats-name">
            <strong>هیئت تیراندازی استان ایلام</strong>
            <span>همراه ورزشکاران برای آینده‌ای روشن‌تر</span>
          </div>
        </section>

        <section className="shooting-lower-section" id="about">
          <span className="shooting-kicker">ABOUT THE FEDERATION</span>
          <h2>معرفی هیئت تیراندازی استان ایلام</h2>
          <p>این درگاه مرجع اطلاع‌رسانی و خدمات عمومی هیئت است. اطلاعات سازمانی و تماس پس از ثبت و تأیید مسئول مجاز منتشر می‌شوند.</p>
        </section>

        <section className="shooting-lower-section" id="news">
          <span className="shooting-kicker">LATEST NEWS</span>
          <h2>اخبار و اطلاعیه‌ها</h2>
          <PublicSportsFeed section="news" />
        </section>

        <section className="shooting-lower-section" id="calendar">
          <span className="shooting-kicker">COMPETITION CALENDAR</span>
          <h2>مسابقات و تقویم</h2>
          <PublicSportsFeed section="calendar" />
          <p><Link href="/portal/competitions">مشاهده مسابقات و شرایط ثبت درخواست شرکت ←</Link></p>
        </section>

        <section className="shooting-lower-section" id="results">
          <span className="shooting-kicker">OFFICIAL RESULTS</span>
          <h2>نتایج رسمی مسابقات</h2>
          <PublicSportsFeed section="results" />
        </section>

        <section className="shooting-lower-section" id="honors">
          <span className="shooting-kicker">CHAMPIONS & HONORS</span>
          <h2>افتخارات هیئت</h2>
          <PublicSportsFeed section="honors" />
          <p><Link href="/hall-of-fame">ورود به تالار افتخارات ←</Link></p>
        </section>

        <section className="shooting-lower-section" id="directory">
          <span className="shooting-kicker">CLUBS & CENTERS</span>
          <h2>باشگاه‌ها و مراکز تیراندازی</h2>
          <PublicSportsFeed section="directory" />
        </section>

        <section className="shooting-lower-section" id="gallery">
          <span className="shooting-kicker">GALLERY</span>
          <h2>گالری تصاویر</h2>
          <p>تصاویر فقط پس از بارگذاری و تأیید انتشار در این بخش قرار می‌گیرند.</p>
        </section>

        <section className="public-registration shooting-registration" id="registration">
          <div className="public-registration-copy">
            <span className="shooting-kicker">MEMBERSHIP SERVICES</span>
            <h2>ثبت‌نام و درخواست عضویت</h2>
            <p>ارسال درخواست اولیه؛ عضویت نهایی پس از بررسی و تأیید مسئول مجاز انجام می‌شود.</p>
          </div>
          <RegistrationForm fixedSportType="تیراندازی" />
        </section>

        <section className="shooting-lower-section" id="renewal">
          <span className="shooting-kicker">MEMBERSHIP RENEWAL</span>
          <h2>تمدید عضویت و پیگیری پرونده</h2>
          <p>برای مشاهده وضعیت پرونده، پیگیری درخواست‌ها و ارسال درخواست تمدید، وارد پنل شخصی ورزشکار شوید.</p>
          <Link href="/portal/login">ورود به پنل ورزشکاران ←</Link>
        </section>

        <section className="shooting-lower-section" id="payment">
          <span className="shooting-kicker">PAYMENTS & RECEIPTS</span>
          <h2>شهریه و هزینه خدمات</h2>
          <p>پرداخت آنلاین در این نسخه فعال نشده است؛ هیچ پرداختی از این صفحه دریافت نمی‌شود. وضعیت هزینه‌ها پس از اتصال و تأیید درگاه پرداخت معتبر اعلام خواهد شد.</p>
        </section>

        <section className="shooting-lower-section" id="contact">
          <span className="shooting-kicker">CONTACT</span>
          <h2>ارتباط با هیئت</h2>
          <p>نشانی، شماره تماس و ساعات پاسخ‌گویی پس از ثبت و تأیید اطلاعات رسمی در همین بخش منتشر می‌شوند.</p>
          <Link href="/portal/login">پیگیری از پنل ورزشکاران ←</Link>
        </section>
      </div>

      <footer className="shooting-footer">
        <strong>هیئت تیراندازی استان ایلام</strong>
        <span>ILAM SHOOTING FEDERATION · POWERED BY METATYA SPORTS OS</span>
        <Link href="/login?next=%2Fadmin">ورود مدیران</Link>
      </footer>
    </main>
  );
}
