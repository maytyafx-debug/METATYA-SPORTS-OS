import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";

export const metadata = {
  title: "هیئت تیراندازی استان ایلام | METATYA SPORT OS",
  description: "پورتال رسمی هیئت تیراندازی استان ایلام؛ اخبار، مسابقات، ورزشکاران و افتخارات",
};

const services = [
  { number: "01", title: "اخبار تیراندازی", detail: "دریافت تازه‌ترین خبرها و اطلاعیه‌های رسمی هیئت.", href: "#news" },
  { number: "02", title: "مسابقات تیراندازی", detail: "برنامه رویدادها و زمان‌بندی مسابقات منتشرشده.", href: "#calendar" },
  { number: "03", title: "نتایج مسابقات", detail: "مشاهده نتایج رسمی پس از تأیید و انتشار.", href: "#results" },
  { number: "04", title: "تالار افتخارات", detail: "معرفی افتخارات ثبت‌شده و مجاز برای انتشار عمومی.", href: "#honors" },
  { number: "05", title: "ثبت‌نام ورزشکاران", detail: "ارسال درخواست عضویت و پیگیری فرآیند بررسی.", href: "#registration" },
  { number: "06", title: "پیگیری درخواست", detail: "مشاهده وضعیت درخواست از پنل شخصی ورزشکار.", href: "#tracking" },
  { number: "07", title: "باشگاه‌ها و سالن‌ها", detail: "یافتن مراکز و باشگاه‌های منتشرشده توسط هیئت.", href: "#directory" },
  { number: "08", title: "اماکن ورزشی", detail: "مشاهده اماکن منتشرشده و ارسال درخواست غیرقطعی.", href: "/portal/facilities" },
];

export default function PublicSportsPortalPage() {
  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/" className="public-brand" aria-label="درگاه عمومی ورزش استان ایلام">
          <span className="public-brand-mark">✦</span>
          <span><strong>هیئت تیراندازی ایلام</strong><small>ILAM SHOOTING FEDERATION</small></span>
        </Link>
        <nav className="public-nav" aria-label="ناوبری درگاه عمومی">
          <a href="#home">صفحه اصلی</a>
          <a href="#disciplines">رشته‌ها</a>
          <a href="#news">اخبار</a>
          <a href="#calendar">مسابقات</a>
          <a href="#directory">باشگاه‌ها و مراکز</a>
          <a href="#honors">تالار افتخارات</a>
          <Link href="/portal/athlete" className="public-admin-link">پنل اختصاصی ورزشکار</Link>
          <Link href="/login?next=%2Fadmin" className="public-admin-link">ورود مدیران</Link>
          <a href="#contact">تماس</a>
        </nav>
      </header>

      <section className="public-hero shooting-hero" id="home">
        <div className="public-hero-copy">
          <span className="public-eyebrow">ILAM PROVINCIAL SHOOTING FEDERATION</span>
          <h1>دقت، تمرکز، افتخار</h1>
          <p>پایگاه رسمی اطلاع‌رسانی هیئت تیراندازی استان ایلام؛ همراه ورزشکاران، قهرمانان، مربیان و خانواده‌های ورزش استان.</p>
          <div className="public-hero-actions">
            <a className="public-primary-action" href="#calendar">مشاهده مسابقات</a>
            <a className="public-secondary-action" href="#registration">ثبت‌نام ورزشکاران</a>
          </div>
          <div className="public-hero-proof"><span>اطلاعات منتشرشده با تأیید هیئت</span><span>دسترسی امن و یکپارچه</span></div>
        </div>
        <div className="public-hero-panel shooting-hero-art" aria-label="نشان گرافیکی تیراندازی"><div className="target-rings"><i></i><i></i><i></i><b>✦</b></div><span className="target-caption">PRECISION • DISCIPLINE • HONOR</span><strong>ILAM SHOOTING</strong><small>PROVINCIAL FEDERATION</small></div>
      </section>

      <section className="public-trust-row" aria-label="اصول درگاه عمومی">
        <div><strong>اطلاعات معتبر</strong><span>نمایش محتوای تأییدشده و منتشرشده</span></div>
        <div><strong>حریم خصوصی</strong><span>عدم انتشار اطلاعات پرونده‌های شخصی</span></div>
        <div><strong>فرآیند شفاف</strong><span>امکان پیگیری درخواست از پنل شخصی</span></div>
      </section>

      <section className="public-section" id="disciplines">
        <div className="public-section-heading">
          <span className="public-eyebrow">SHOOTING DISCIPLINES</span>
          <h2>رشته‌های تیراندازی</h2>
          <p>فهرست رشته‌ها و گرایش‌های فعال پس از دریافت و تأیید اطلاعات رسمی هیئت در این بخش منتشر خواهد شد.</p>
        </div>
        <div className="public-empty-state">
          <strong>فهرست رسمی رشته‌ها هنوز در سامانه ثبت و تأیید نشده است.</strong>
          <small>برای جلوگیری از نمایش اطلاعات ناقص یا نادرست، فعلاً رشته‌ای به‌عنوان فعال معرفی نمی‌شود.</small>
        </div>
      </section>

      <section className="public-section" id="services">
        <div className="public-section-heading">
          <span className="public-eyebrow">PUBLIC SERVICES</span>
          <h2>خدمات و دسترسی سریع</h2>
          <p>دسترسی به بخش‌های اطلاع‌رسانی، مسابقات، درخواست‌ها و امکانات عمومی هیئت.</p>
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
        <div className="public-section-heading"><span className="public-eyebrow">NEWS & ANNOUNCEMENTS</span><h2>اخبار و اطلاعیه‌های رسمی</h2><p>خبرها و اطلاعیه‌هایی که توسط مدیران مجاز تأیید و منتشر شده‌اند.</p></div>
        <PublicSportsFeed section="news" />
      </section>

      <section className="public-updates public-updates-wide" id="calendar">
        <div className="public-section-heading"><span className="public-eyebrow">COMPETITION CALENDAR</span><h2>تقویم و برنامه مسابقات</h2><p>زمان و محل رویدادهای رسمی منتشرشده؛ برنامه‌های تأییدنشده در این تقویم نمایش داده نمی‌شوند.</p></div>
        <PublicSportsFeed section="calendar" />
      </section>

      <section className="public-updates public-updates-wide" id="results">
        <div className="public-section-heading"><span className="public-eyebrow">OFFICIAL RESULTS</span><h2>نتایج تأییدشده مسابقات</h2><p>نتایج عمومی پس از تأیید و انتشار مسئول مربوط نمایش داده می‌شوند؛ اطلاعات خصوصی ورزشکاران در این بخش قرار نمی‌گیرد.</p></div>
        <PublicSportsFeed section="results" />
      </section>

      <section className="public-updates public-updates-wide" id="honors">
        <div className="public-section-heading"><span className="public-eyebrow">CHAMPIONS & HONORS</span><h2>قهرمانان و افتخارات</h2><p>این بخش برای معرفی افتخارات تأییدشده با رعایت رضایت و حریم خصوصی ورزشکاران در نظر گرفته شده است.</p></div>
        <PublicSportsFeed section="honors" />
      </section>

      <section className="public-section" id="directory">
        <div className="public-section-heading"><span className="public-eyebrow">SPORTS DIRECTORY</span><h2>باشگاه‌ها و مراکز ورزشی</h2><p>اطلاعات تماس عمومی فقط برای مراکزی نمایش داده می‌شود که توسط هیئت منتشر شده باشند.</p></div>
        <PublicSportsFeed section="directory" />
      </section>

      <section className="public-registration" id="registration">
        <div className="public-registration-copy"><span className="public-eyebrow">MEMBERSHIP SERVICES</span><h2>ثبت درخواست عضویت ورزشی</h2><p>فرم زیر برای ارسال درخواست اولیه است. عضویت فقط پس از بررسی و تأیید مرجع مجاز معتبر خواهد شد.</p><ul><li>ثبت درخواست اولیه عضویت</li><li>بررسی توسط مسئول مجاز سازمان</li><li>اطلاع‌رسانی نتیجه از مسیر تماس ثبت‌شده</li></ul></div>
        <RegistrationForm />
      </section>

      <section className="public-tracking" id="tracking">
        <div><span className="public-eyebrow">ATHLETE SELF-SERVICE</span><h2>پیگیری درخواست و تمدید عضویت</h2><p>برای مشاهده وضعیت پرونده، پیگیری درخواست‌های ثبت‌شده و ارسال درخواست تمدید، وارد پنل شخصی ورزشکار شوید.</p></div>
        <div className="public-tracking-actions"><Link href="/portal/account" className="public-primary-action">ورود به پنل ورزشکار</Link><span>اطلاعات پرونده فقط پس از ورود و احراز دسترسی نمایش داده می‌شود.</span></div>
      </section>

      <section className="public-tracking public-payment" id="payment">
        <div><span className="public-eyebrow">PAYMENTS & RECEIPTS</span><h2>پرداخت و پیگیری مالی</h2><p>بخش پرداخت پس از اتصال درگاه معتبر، ثبت تراکنش، تطبیق مالی و صدور رسید فعال خواهد شد. در حال حاضر پرداخت آنلاین از این صفحه انجام نمی‌شود.</p></div>
        <div className="public-tracking-actions"><span className="public-payment-status">درگاه پرداخت هنوز فعال نشده است</span><span>برای پیگیری درخواست‌های قبلی، از پنل شخصی استفاده کنید.</span><Link href="/portal/account" className="public-secondary-action">مشاهده پنل شخصی</Link></div>
      </section>

      <section className="public-tracking" id="contact">
        <div><span className="public-eyebrow">CONTACT & SUPPORT</span><h2>راه‌های ارتباط با هیئت</h2><p>شماره تلفن، نشانی و ایمیل رسمی هنوز در تنظیمات تأییدشدهٔ سامانه ثبت نشده‌اند؛ برای جلوگیری از نمایش اطلاعات نادرست، فعلاً راه تماس مستقیمی درج نشده است.</p></div>
        <div className="public-tracking-actions"><span className="public-payment-status">اطلاعات تماس رسمی در انتظار ثبت</span><span>برای ارسال درخواست عمومی، از فرم موجود استفاده کنید.</span><a href="#registration" className="public-primary-action">رفتن به فرم درخواست</a></div>
      </section>

      <footer className="public-footer">
        <Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA SPORT OS</strong><small>ILAM PROVINCIAL SPORTS BOARD</small></span></Link>
        <span>درگاه عمومی خدمات و اطلاع‌رسانی ورزشی استان ایلام</span>
        <Link href="/login?next=%2Fadmin">ورود به پنل مدیریت</Link>
      </footer>
    </main>
  );
}
