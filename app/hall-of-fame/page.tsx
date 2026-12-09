import Link from "next/link";
import PublicSportsFeed from "../portal/public-feed";

export const metadata = {
  title: "تالار افتخارات ورزش استان ایلام | METATYA SPORTS OS",
  description: "نمایش افتخارات، مدال‌ها و عناوین تأییدشده ورزش استان ایلام",
};

export default function HallOfFamePage() {
  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/portal" className="public-brand" aria-label="بازگشت به درگاه عمومی ورزش استان ایلام">
          <span className="public-brand-mark">M</span>
          <span><strong>METATYA</strong><small>SPORTS PUBLIC PORTAL</small></span>
        </Link>
        <nav className="public-nav" aria-label="ناوبری">
          <Link href="/portal">درگاه عمومی</Link>
          <Link href="/portal#honors">بخش افتخارات</Link>
        </nav>
      </header>
      <section className="public-section" id="honors">
        <div className="public-section-heading">
          <span className="public-eyebrow">ILAM SPORTS HONORS</span>
          <h1>تالار افتخارات ورزش استان ایلام</h1>
          <p>افتخاراتی که در سامانه ثبت، بررسی و برای نمایش عمومی تأیید شده‌اند.</p>
        </div>
        <PublicSportsFeed section="honors" />
      </section>
    </main>
  );
}
