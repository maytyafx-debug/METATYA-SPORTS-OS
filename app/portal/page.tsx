import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";

export const metadata = {
  title: "درگاه عمومی ورزش استان ایلام | METATYA SPORT OS",
  description: "درگاه رسمی اطلاع‌رسانی، خدمات و ثبت درخواست عضویت ورزشی استان ایلام",
};

const services = [
  { number: "01", title: "اخبار و اطلاعیه‌ها", detail: "دسترسی به اطلاعیه‌ها و اخبار رسمی پس از تأیید و انتشار هیئت." },
  { number: "02", title: "تقویم رویدادها", detail: "برنامه مسابقات، رویدادها و زمان‌بندی فعالیت‌های ورزشی." },
  { number: "03", title: "نتایج و افتخارات", detail: "مشاهده نتایج و سوابقی که انتشار عمومی آن‌ها تأیید شده باشد." },
  { number: "04", title: "باشگاه‌ها و مراکز", detail: "دسترسی به فهرست مراکز و باشگاه‌های تأییدشده ورزشی." },
  { number: "05", title: "خدمات ورزشکاران", detail: "ارسال درخواست اولیه عضویت و پیگیری آن از مسیرهای رسمی." },
];

export default function PublicSportsPortalPage() {
  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/portal" className="public-brand" aria-label="درگاه عمومی ورزش استان ایلام">
          <span className="public-brand-mark">M</span>
          <span><strong>METATYA</strong><small>SPORTS PUBLIC PORTAL</small></span>
        </Link>
        <nav className="public-nav" aria-label="ناوبری درگاه عمومی">
          <a href="#services">خدمات</a>
          <a href="#updates">اطلاعیه‌ها و تقویم</a>
          <a href="#registration">درخواست عضویت</a>
          <Link href="/portal/account" className="public-admin-link">پنل ورزشکاران</Link>
          <Link href="/login" className="public-admin-link">ورود مدیران</Link>
        </nav>
      </header>

      <section className="public-hero">
        <div className="public-hero-copy">
          <span className="public-eyebrow">ILAM PROVINCIAL SPORTS BOARD</span>
          <h1>درگاه یکپارچه خدمات و اطلاع‌رسانی ورزش استان ایلام</h1>
          <p>مسیر رسمی دسترسی ورزشکاران، خانواده‌ها، مربیان و علاقه‌مندان به خدمات و اطلاعات ورزشی؛ با حفظ اعتبار داده‌ها و حریم خصوصی.</p>
          <div className="public-hero-actions">
            <a className="public-primary-action" href="#registration">ثبت درخواست عضویت</a>
            <a className="public-secondary-action" href="#services">آشنایی با خدمات</a>
          </div>
        </div>
        <div className="public-hero-panel" aria-label="اصول درگاه عمومی">
          <span className="public-panel-kicker">TRUSTED SPORTS SERVICES</span>
          <div className="public-orbit"><span>SPORT</span><strong>ILAM</strong><small>PUBLIC PORTAL</small></div>
          <div className="public-panel-foot"><span>اطلاعات تأییدشده</span><span>دسترسی امن و شفاف</span></div>
        </div>
      </section>

      <section className="public-trust-row" aria-label="اصول انتشار اطلاعات">
        <div><strong>انتشار مسئولانه</strong><span>اطلاعات عمومی پس از تأیید مرجع مربوط</span></div>
        <div><strong>حفظ حریم خصوصی</strong><span>عدم نمایش اطلاعات پرونده‌های خصوصی</span></div>
        <div><strong>فرآیند شفاف</strong><span>درخواست اولیه به‌معنای عضویت قطعی نیست</span></div>
      </section>

      <section className="public-section" id="services">
        <div className="public-section-heading">
          <span className="public-eyebrow">PUBLIC SERVICES</span>
          <h2>خدمات درگاه عمومی</h2>
          <p>ساختار خدمات مشترک است و جزئیات هر رشته ورزشی متناسب با مقررات و نیازهای همان رشته تکمیل می‌شود.</p>
        </div>
        <div className="public-service-grid">
          {services.map((service) => (
            <article className="public-service-card" key={service.number}>
              <span>{service.number}</span><h3>{service.title}</h3><p>{service.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="public-updates" id="updates">
        <div>
          <span className="public-eyebrow">OFFICIAL UPDATES</span>
          <h2>اخبار، تقویم و نتایج رسمی</h2>
          <p>رویدادها و نتایج پس از تأیید مدیر سازمان از داده‌های سامانه نمایش داده می‌شوند. محتوای تأییدنشده یا اطلاعات هویتی ورزشکاران در این بخش منتشر نمی‌شود.</p>
        </div>
        <PublicSportsFeed />
      </section>

      <section className="public-registration" id="registration">
        <div className="public-registration-copy">
          <span className="public-eyebrow">MEMBERSHIP REQUEST</span>
          <h2>درخواست اولیه عضویت ورزشی</h2>
          <p>اطلاعات این فرم فقط برای بررسی درخواست استفاده می‌شود. ارسال فرم به‌معنای تأیید عضویت، صدور کارت یا ثبت‌نام قطعی در مسابقه نیست.</p>
          <ul><li>بررسی درخواست توسط مسئول مجاز</li><li>تماس از مسیر اطلاعاتی که ثبت می‌کنید</li><li>تکمیل مراحل رسمی پس از تأیید اولیه</li></ul>
        </div>
        <RegistrationForm />
      </section>

      <footer className="public-footer">
        <Link href="/portal" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA SPORT OS</strong><small>ILAM PROVINCIAL SPORTS BOARD</small></span></Link>
        <span>درگاه عمومی خدمات و اطلاع‌رسانی ورزشی</span>
        <Link href="/login">ورود به سامانه مدیریت داخلی</Link>
      </footer>
    </main>
  );
}
