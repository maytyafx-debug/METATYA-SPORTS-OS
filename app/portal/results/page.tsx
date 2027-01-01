import "../shooting-hall.css";
import Link from "next/link";
import PublicSportsFeed from "../public-feed";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "مرکز نتایج رسمی | هیئت تیراندازی استان ایلام",
  description: "نتایج مسابقات تأییدشده و منتشرشده هیئت تیراندازی استان ایلام",
};

export default function PublicResultsPage() {
  return (
    <main className="public-portal shooting-portal" dir="rtl">
      <header className="shooting-topline">
        <Link href="/portal" className="shooting-all-link">بازگشت به درگاه اصلی ←</Link>
        <div className="shooting-topline-date"><strong>مرکز نتایج رسمی مسابقات</strong></div>
      </header>
      <section className="shooting-lower-section" id="results">
        <span className="shooting-kicker">OFFICIAL RESULTS</span>
        <h1>نتایج و رکوردهای رسمی</h1>
        <p>در این بخش فقط نتایجی نمایش داده می‌شوند که از مسیر مدیریت بررسی، تأیید و برای انتشار عمومی فعال شده‌اند. نام و تصویر ورزشکار فقط با مجوز انتشار معتبر نمایش داده می‌شود.</p>
        <PublicSportsFeed section="results" />
        <p className="public-data-note">در صورت نبود نتیجه، داده‌ای ساخته یا حدس زده نمی‌شود؛ پس از تأیید و انتشار رسمی، اطلاعات در همین صفحه نمایش داده خواهد شد.</p>
        <Link href="/portal" className="shooting-all-link">بازگشت به صفحه اصلی ←</Link>
      </section>
    </main>
  );
}
