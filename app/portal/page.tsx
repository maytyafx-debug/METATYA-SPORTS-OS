import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";
import PublicSportsCatalogue from "./sports-catalogue";

export const metadata = {
  title: "درگاه عمومی ورزش استان ایلام | METATYA SPORT OS",
  description: "درگاه رسمی اخبار، تقویم مسابقات، نتایج تأییدشده و خدمات ورزشکاران استان ایلام",
};

const services = [
  { number: "01", title: "اخبار و اطلاعیه‌ها", detail: "دریافت تازه‌ترین خبرها و اطلاعیه‌های رسمی هیئت.", href: "#news" },
  { number: "02", title: "تقویم مسابقات", detail: "برنامه رویدادها و زمان‌بندی مسابقات منتشرشده.", href: "#calendar" },
  { number: "03", title: "نتایج تأییدشده", detail: "مشاهده نتایج رسمی پس از تأیید و انتشار.", href: "#results" },
  { number: "04", title: "قهرمانان و افتخارات", detail: "معرفی افتخارات ثبت‌شده و مجاز برای انتشار عمومی.", href: "#honors" },
  { number: "05", title: "ثبت‌نام و تمدید", detail: "ارسال درخواست عضویت و پیگیری فرآیند بررسی.", href: "#registration" },
  { number: "06", title: "پیگیری درخواست", detail: "مشاهده وضعیت درخواست از پنل شخصی ورزشکار.", href: "#tracking" },
  { number: "07", title: "باشگاه‌ها و مراکز", detail: "یافتن مراکز و باشگاه‌های منتشرشده توسط هیئت.", href: "#directory" },
  { number: "08", title: "اماکن و درخواست رزرو", detail: "مشاهده اماکن منتشرشده و ارسال درخواست غیرقطعی.", href: "/portal/facilities" },
  { number: "09", title: "شرکت در مسابقات", detail: "مشاهده فراخوان‌ها، شرایط و ثبت درخواست شرکت در مسابقات.", href: "/portal/competitions" },
  { number: "10", title: "درخواست تمدید عضویت", detail: "ارسال و پیگیری درخواست تمدید از پنل اختصاصی ورزشکار.", href: "#renewal" },
  { number: "11", title: "پرداخت شهریه و هزینه‌ها", detail: "مشاهده وضعیت خدمات پرداخت؛ پرداخت آنلاین پس از فعال‌سازی درگاه.", href: "#payment" },
  { number: "12", title: "ارتباط با هیئت", detail: "مشاهده راهنمای ارتباط و ارسال درخواست از مسیرهای رسمی.", href: "#contact" },
];

export default function PublicSportsPortalPage() {
  return (
    <main className="public-portal" dir="rtl">
      <a className="public-skip-link" href="#main-content">رفتن به محتوای اصلی</a>
      <header className="public-header">
        <Link href="/portal" className="public-brand" aria-label="درگاه عمومی ورزش استان ایلام">
          <span className="public-brand-mark">M</span>
          <span><strong>METATYA</strong><small>SPORTS PUBLIC PORTAL</small></span>
        </Link>
        <nav className="public-nav" aria-label="منوی اصلی وب‌سایت عمومی">
          <a href="#home">صفحه اصلی</a>
          <a href="#sports">رشته‌های ورزشی</a>
          <a href="#news">اخبار و اطلاعیه‌ها</a>
          <a href="#calendar">مسابقات و رویدادها</a>
          <a href="#athletes">ورزشکاران</a>
          <a href="#honors">تالار افتخارات</a>
          <a href="#contact">ارتباط با ما</a>
          <details className="public-nav-dropdown">
            <summary>خدمات کاربران</summary>
            <div className="public-nav-dropdown-menu">
              <a href="#registration">ثبت‌نام اولیه</a>
              <Link href="/portal/competitions">ثبت‌نام مسابقات</Link>
              <a href="#renewal">درخواست ثبت‌نام و تمدید</a>
              <a href="#payment">پرداخت شهریه</a>
            </div>
          </details>
          <details className="public-nav-dropdown">
            <summary className="public-admin-link">پنل کاربری</summary>
            <div className="public-nav-dropdown-menu">
              <Link href="/portal/login">ورود ورزشکاران</Link>
              <Link href="/login">ورود مدیران و مسئولان</Link>
            </div>
          </details>
        </nav>
      </header>

      <section className="public-hero" id="home" aria-labelledby="public-page-title">
        <div className="public-hero-copy">
          <span className="public-eyebrow">ILAM PROVINCIAL SPORTS BOARD</span>
          <h1 id="public-page-title">همراه ورزش استان ایلام؛ از خبر و مسابقه تا خدمات ورزشکاران</h1>
          <p>درگاه رسمی دسترسی ورزشکاران، خانواده‌ها، مربیان و علاقه‌مندان به اخبار، برنامه مسابقات، نتایج تأییدشده و خدمات ورزشی استان.</p>
          <div className="public-hero-actions">
            <a className="public-primary-action" href="#registration">شروع ثبت درخواست</a>
            <a className="public-secondary-action" href="#calendar">مشاهده تقویم مسابقات</a>
          </div>
          <div className="public-hero-proof"><span>اطلاعات منتشرشده با تأیید هیئت</span><span>دسترسی امن و یکپارچه</span></div>
        </div>
        <div className="public-hero-panel" aria-label="درگاه عمومی ورزش استان ایلام">
          <span className="public-panel-kicker">ILAM PROVINCIAL SPORTS</span>
          <div className="public-orbit"><span>SPORTS</span><strong>ILAM</strong><small>PUBLIC PORTAL</small></div>
          <div className="public-panel-foot"><span>اخبار رسمی</span><span>خدمات ورزشکاران</span></div>
        </div>
      </section>

      <div id="main-content" tabIndex={-1}>
      <section className="public-trust-row" aria-label="اصول درگاه عمومی">
        <div><strong>اطلاعات معتبر</strong><span>نمایش محتوای تأییدشده و منتشرشده</span></div>
        <div><strong>حریم خصوصی</strong><span>عدم انتشار اطلاعات پرونده‌های شخصی</span></div>
        <div><strong>فرآیند شفاف</strong><span>امکان پیگیری درخواست از پنل شخصی</span></div>
      </section>

      <section className="public-section" id="services">
        <div className="public-section-heading">
          <span className="public-eyebrow">PUBLIC SERVICES</span>
          <h2>همه خدمات در یک درگاه</h2>
          <p>ساختار مشترک است و اطلاعات و فرآیندهای هر رشته ورزشی متناسب با مقررات همان رشته ارائه می‌شود.</p>
        </div>
        <div className="public-service-grid">
          {services.map((service) => (
            <a className="public-service-card public-service-link" href={service.href} key={service.number}>
              <span>{service.number}</span><h3>{service.title}</h3><p>{service.detail}</p><small>مشاهده بخش ←</small>
            </a>
          ))}
        </div>
      </section>

      <section className="public-updates public-updates-wide" id="news">
        <div className="public-section-heading">
          <span className="public-eyebrow">NEWS & ANNOUNCEMENTS</span>
          <h2>اخبار و اطلاعیه‌های رسمی</h2>
          <p>خبرها و اطلاعیه‌هایی که توسط مدیران مجاز تأیید و منتشر شده‌اند.</p>
        </div>
        <PublicSportsFeed section="news" />
      </section>

      <section className="public-updates public-updates-wide" id="calendar">
        <div className="public-section-heading">
          <span className="public-eyebrow">COMPETITION CALENDAR</span>
          <h2>تقویم و برنامه مسابقات</h2>
          <p>زمان و محل رویدادهای رسمی منتشرشده؛ برنامه‌های تأییدنشده در این تقویم نمایش داده نمی‌شوند.</p>
        </div>
        <PublicSportsFeed section="calendar" />
      </section>

      <section className="public-updates public-updates-wide" id="results">
        <div className="public-section-heading">
          <span className="public-eyebrow">OFFICIAL RESULTS</span>
          <h2>نتایج تأییدشده مسابقات</h2>
          <p>نتایج عمومی پس از تأیید و انتشار مسئول مربوط نمایش داده می‌شوند؛ اطلاعات خصوصی ورزشکاران در این بخش قرار نمی‌گیرد.</p>
        </div>
        <PublicSportsFeed section="results" />
      </section>

      <section className="public-updates public-updates-wide" id="honors">
        <div className="public-section-heading">
          <span className="public-eyebrow">CHAMPIONS & HONORS</span>
          <h2>قهرمانان و افتخارات</h2>
          <p>این بخش برای معرفی افتخارات تأییدشده با رعایت رضایت و حریم خصوصی ورزشکاران در نظر گرفته شده است.</p>
        </div>
        <PublicSportsFeed section="honors" />
      </section>

      <section className="public-section" id="sports">
        <div className="public-section-heading">
          <span className="public-eyebrow">SPORTS DIRECTORY</span>
          <h2>رشته‌ها، هیئت‌ها و مراکز ورزشی</h2>
          <p>اطلاعات تماس عمومی فقط برای مراکزی نمایش داده می‌شود که توسط هیئت منتشر شده باشند.</p>
        </div>
        <PublicSportsCatalogue />
        <div className="public-section-heading public-sports-directory-heading">
          <h3>هیئت‌ها، باشگاه‌ها و مراکز ورزشی</h3>
          <p>اطلاعات تکمیلی هر رشته و واحد استانی پس از ثبت و تأیید اطلاعات رسمی در این بخش نمایش داده می‌شود.</p>
        </div>
        <PublicSportsFeed section="directory" />
      </section>

      <section className="public-registration" id="registration">
        <div className="public-registration-copy">
          <span className="public-eyebrow">MEMBERSHIP SERVICES</span>
          <h2>ثبت درخواست عضویت ورزشی</h2>
          <p>فرم زیر برای ارسال درخواست اولیه است. عضویت فقط پس از بررسی و تأیید مرجع مجاز معتبر خواهد شد.</p>
          <ul><li>ثبت درخواست اولیه عضویت</li><li>بررسی توسط مسئول مجاز سازمان</li><li>اطلاع‌رسانی نتیجه از مسیر تماس ثبت‌شده</li></ul>
        </div>
        <RegistrationForm />
      </section>

      <section className="public-tracking" id="tracking">
        <div>
          <span className="public-eyebrow">ATHLETE SELF-SERVICE</span>
          <h2>پیگیری درخواست و تمدید عضویت</h2>
          <p>برای مشاهده وضعیت پرونده، پیگیری درخواست‌های ثبت‌شده و ارسال درخواست تمدید، وارد پنل شخصی ورزشکار شوید.</p>
        </div>
        <div className="public-tracking-actions">
          <Link href="/portal/login" className="public-primary-action">ورود به پنل ورزشکار</Link>
          <span>اطلاعات پرونده فقط پس از ورود و احراز دسترسی نمایش داده می‌شود.</span>
        </div>
      </section>

      <section className="public-tracking public-payment" id="payment">
        <div>
          <span className="public-eyebrow">PAYMENTS & RECEIPTS</span>
          <h2>پرداخت شهریه و هزینه خدمات</h2>
          <p>بخش پرداخت پس از اتصال درگاه معتبر، ثبت تراکنش، تطبیق مالی و صدور رسید فعال خواهد شد. در حال حاضر پرداخت آنلاین از این صفحه انجام نمی‌شود.</p>
        </div>
        <div className="public-tracking-actions">
          <span className="public-payment-status">درگاه پرداخت هنوز فعال نشده است</span>
          <span>برای پیگیری درخواست‌های قبلی، از پنل شخصی استفاده کنید.</span>
          <Link href="/portal/login" className="public-secondary-action">ورود به پنل شخصی</Link>
        </div>
      </section>

      <section className="public-section" id="athletes">
        <div className="public-section-heading">
          <span className="public-eyebrow">ATHLETE INFORMATION & SERVICES</span>
          <h2>ورزشکاران</h2>
          <p>اطلاعات عمومی و مجاز ورزشکاران، معرفی دستاوردهای منتشرشده و راهنمای دریافت خدمات. اطلاعات پرونده، تماس و سوابق خصوصی فقط در پنل احرازشده و برای صاحب حساب یا افراد مجاز قابل مشاهده است.</p>
        </div>
        <div className="public-service-grid">
          <a className="public-service-card public-service-link" href="#honors"><span>01</span><h3>معرفی قهرمانان</h3><p>مشاهده افتخارات و نتایج تأییدشده و منتشرشده.</p><small>مشاهده افتخارات ←</small></a>
          <a className="public-service-card public-service-link" href="/portal/login"><span>02</span><h3>خدمات اختصاصی ورزشکار</h3><p>پیگیری درخواست‌ها و مشاهده اطلاعات مجاز پرونده پس از ورود.</p><small>ورود به پنل کاربری ←</small></a>
        </div>
      </section>

      <section className="public-tracking" id="participation">
        <div>
          <span className="public-eyebrow">COMPETITION PARTICIPATION</span>
          <h2>ثبت درخواست شرکت در مسابقات</h2>
          <p>فراخوان‌ها، شرایط سنی و فنی، مدارک لازم و مهلت ثبت‌نام هر مسابقه باید در صفحه همان رویداد اعلام شود. پس از انتشار فراخوان، مسیر ثبت درخواست همان رویداد از این بخش در دسترس قرار می‌گیرد.</p>
        </div>
        <div className="public-tracking-actions">
          <Link className="public-primary-action" href="/portal/competitions">مشاهده مسابقات و ثبت درخواست شرکت</Link>
          <span>ثبت درخواست نهایی فقط مطابق شرایط اعلام‌شده هر مسابقه انجام می‌شود.</span>
        </div>
      </section>

      <section className="public-tracking" id="renewal">
        <div>
          <span className="public-eyebrow">MEMBERSHIP RENEWAL</span>
          <h2>درخواست تمدید عضویت</h2>
          <p>ورزشکاران می‌توانند پس از ورود به پنل اختصاصی، درخواست تمدید عضویت را ارسال و وضعیت بررسی آن را پیگیری کنند.</p>
        </div>
        <div className="public-tracking-actions">
          <Link href="/portal/login" className="public-primary-action">ورود به پنل و درخواست تمدید</Link>
          <span>مشاهده پرونده و درخواست‌ها فقط پس از احراز هویت امکان‌پذیر است.</span>
        </div>
      </section>

      <section className="public-tracking" id="contact">
        <div>
          <span className="public-eyebrow">CONTACT THE SPORTS BOARD</span>
          <h2>ارتباط با هیئت</h2>
          <p>اطلاعات تماس رسمی، نشانی و ساعات پاسخ‌گویی پس از تأیید و ثبت توسط هیئت در همین بخش منتشر می‌شود. برای شروع فرایند عضویت نیز می‌توانید درخواست خود را از فرم عمومی ارسال کنید.</p>
        </div>
        <div className="public-tracking-actions">
          <a className="public-primary-action" href="#registration">ارسال درخواست عمومی</a>
          <span>از انتشار شماره تماس یا نشانی تأییدنشده خودداری می‌شود.</span>
        </div>
      </section>


      </div>
      <footer className="public-footer">
        <Link href="/portal" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA SPORT OS</strong><small>ILAM PROVINCIAL SPORTS BOARD</small></span></Link>
        <span>درگاه عمومی خدمات و اطلاع‌رسانی ورزشی استان ایلام</span>
        <Link href="/login">ورود مسئولان هیئت</Link>
      </footer>
    </main>
  );
}
