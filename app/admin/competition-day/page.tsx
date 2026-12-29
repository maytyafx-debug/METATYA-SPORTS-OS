import Link from "next/link";

const operations = [
  { title: "ثبت و انتشار نتایج مسابقه", description: "ثبت امتیاز، رتبه و رده؛ بارگذاری تصویر نتیجه و ارسال برای تأیید انتشار.", href: "/admin#results", action: "ورود به مدیریت نتایج" },
  { title: "بررسی پرونده و فعال‌سازی ورزشکار", description: "از فهرست ورزشکاران، هویت را بررسی و فقط پس از تکمیل مدارک و شرایط لازم عضویت را فعال کنید.", href: "/admin#athletes", action: "ورود به بانک ورزشکاران", secondaryHref: "/admin/identity-documents", secondaryAction: "صف بررسی مدارک هویتی" },
  { title: "گالری تصاویر مسابقه", description: "انتخاب مسابقه تکمیل‌شده، بارگذاری تصویر، ثبت شرح و مدیریت تصاویر منتشرشده.", href: "/admin/gallery", action: "ورود به گالری" },
  { title: "اخبار و اطلاعیه‌های تصویری", description: "ثبت خبر یا اطلاعیه همراه تصویر، ذخیره پیش‌نویس و انتشار پس از بررسی.", href: "/announcements", action: "ورود به تحریریه" },
];

export default function CompetitionDayOperationsPage() {
  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/admin" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>COMPETITION DAY OPERATIONS</small></span></Link>
        <Link href="/admin" className="public-admin-link">بازگشت به داشبورد</Link>
      </header>
      <section className="public-section">
        <div className="public-section-heading">
          <span className="public-eyebrow">MATCH DAY · ILAM</span>
          <h1>میز عملیات روز مسابقه</h1>
          <p>ورود یکپارچه به چهار کار اصلی مسابقه با همان حساب مدیریتی و سازمان فعال.</p>
        </div>
        <div className="hall-grid">
          {operations.map((item, index) => (
            <article className="hall-card" key={item.href}>
              <div className="hall-card-content">
                <span className="hall-discipline">۰{index + 1} · عملیات مسابقه</span>
                <h2>{item.title}</h2>
                <p>{item.description}</p>
                <Link href={item.href} className="button button-primary">{item.action}</Link>
                {"secondaryHref" in item && item.secondaryHref ? <p><Link href={item.secondaryHref}>{item.secondaryAction}</Link></p> : null}
              </div>
            </article>
          ))}
        </div>
        <div className="hall-empty" role="note">
          <strong>یادآوری پیش از ثبت واقعی</strong>
          <span>ثبت نتیجه و تصویر فقط زمانی مجاز است که ساختار دیتابیس، مخزن تصاویر و مجوزهای سازمان فعال و آزمون شده باشند. وضعیت فعلی این چهار بخش از طریق آزمون‌های PR139 در حال بررسی است؛ این صفحه به‌تنهایی نشانه فعال بودن ذخیره‌سازی واقعی نیست.</span>
        </div>
      </section>
    </main>
  );
}
