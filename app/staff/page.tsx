import Link from "next/link";

export default function StaffDashboardPage() {
  return (
    <main className="content-area" dir="rtl">
      <header className="topbar">
        <div>
          <span className="topbar-kicker">METATYA SPORTS OS · STAFF WORKSPACE</span>
          <h1>پنل کارکنان</h1>
          <p>دسترسی محدود به عملیات سالن‌ها و گزارش‌های سازمانی بر اساس نقش و سازمان فعال.</p>
        </div>
        <Link href="/portal" className="button button-quiet">درگاه عمومی</Link>
      </header>
      <section className="content-panel">
        <h2>ماژول‌های مجاز</h2>
        <p className="module-note">دسترسی هر بخش در سمت سرور نیز کنترل می‌شود؛ مشاهده این پیوند به‌تنهایی مجوز انجام عملیات نیست.</p>
        <div className="form-actions">
          <Link href="/facilities" className="button button-primary">مدیریت سالن‌ها و رزرو</Link>
          <Link href="/reports" className="button button-secondary">گزارش‌ها و تحلیل‌ها</Link>
          <Link href="/training" className="button button-secondary">برنامه تمرین و حضور و غیاب</Link>
          <Link href="/training" className="button button-secondary">برنامه تمرین و حضور و غیاب</Link>
        </div>
      </section>
    </main>
  );
}
