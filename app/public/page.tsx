import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "درگاه عمومی | سامانه مدیریت ورزشی استان ایلام",
  description: "درگاه عمومی اطلاع‌رسانی، خدمات و افتخارات ورزش استان ایلام",
};

type FeedAnnouncement = {
  id: string;
  title?: string | null;
  summary?: string | null;
  category?: string | null;
  published_at?: string | null;
  created_at?: string | null;
};
type PublicFeed = {
  items?: unknown[];
  announcements?: FeedAnnouncement[];
  directory?: unknown[];
  honors?: unknown[];
  error?: string;
};

async function loadPublicFeed(): Promise<PublicFeed> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000";
  try {
    const response = await fetch(new URL("/api/public/sports-feed", base), { cache: "no-store" });
    if (!response.ok) return { error: "unavailable" };
    return await response.json() as PublicFeed;
  } catch {
    return { error: "unavailable" };
  }
}

const publicSections = [
  { href: "/hall-of-fame", title: "تالار افتخارات", description: "قهرمانان، مدال‌ها و دستاوردهای تأییدشده", eyebrow: "HALL OF FAME" },
  { href: "/announcements", title: "اخبار و اطلاعیه‌ها", description: "اطلاع‌رسانی رسمی و تازه‌ترین خبرهای هیئت", eyebrow: "NEWS & NOTICES" },
  { href: "/directory", title: "باشگاه‌ها و مراکز ورزشی", description: "آشنایی با مراکز و ظرفیت‌های ورزشی استان", eyebrow: "SPORTS DIRECTORY" },
  { href: "/publication", title: "انتشارات و رسانه", description: "محتوا و اطلاع‌رسانی‌های منتشرشده", eyebrow: "MEDIA" },
];

export default async function PublicWebsitePage() {
  const feed = await loadPublicFeed();
  const announcements = (feed.announcements ?? []).slice(0, 4);
  const stats = [
    { label: "خبر و اطلاعیه منتشرشده", value: feed.announcements?.length ?? 0 },
    { label: "باشگاه و مرکز قابل نمایش", value: feed.directory?.length ?? 0 },
    { label: "افتخار ثبت‌شده در ویترین", value: feed.honors?.length ?? 0 },
  ];

  return (
    <main className="hall-page" dir="rtl">
      <header className="hall-header">
        <Link href="/public" className="hall-brand">METATYA <span>SPORTS OS</span></Link>
        <nav aria-label="ناوبری درگاه عمومی">
          <Link href="/hall-of-fame">تالار افتخارات</Link>
          <Link href="/announcements">اخبار</Link>
          <Link href="/directory">باشگاه‌ها</Link>
          <Link href="/login">ورود مدیران</Link>
        </nav>
      </header>

      <section className="hall-hero">
        <span className="hall-kicker">ILAM PROVINCIAL SPORTS</span>
        <h1>درگاه عمومی ورزش استان ایلام</h1>
        <p>مرجع عمومی اخبار، رویدادها، باشگاه‌ها و افتخارات ورزشی استان؛ متصل به سامانه مدیریتی و مبتنی بر اطلاعاتی که برای انتشار عمومی تأیید شده‌اند.</p>
        <div className="hall-admin-links" style={{ justifyContent: "center", marginTop: 26 }}>
          <Link className="button" href="/hall-of-fame">مشاهده تالار افتخارات</Link>
          <Link className="button button-quiet" href="/login">ورود به بخش مدیریتی</Link>
        </div>
      </section>

      <section className="hall-section">
        <div className="hall-stats" aria-label="خلاصه محتوای عمومی">
          {stats.map((item) => (
            <article key={item.label}><span>{item.label}</span><strong>{item.value.toLocaleString("fa-IR")}</strong></article>
          ))}
        </div>
      </section>

      <section className="hall-section">
        <div className="hall-section-heading"><span>PUBLIC SERVICES</span><h2>بخش‌های درگاه عمومی</h2></div>
        <div className="hall-grid">
          {publicSections.map((section) => (
            <article className="hall-card" key={section.href}>
              <div className="hall-card-content">
                <span className="hall-discipline">{section.eyebrow}</span>
                <h3>{section.title}</h3>
                <p>{section.description}</p>
                <Link className="button button-quiet" href={section.href}>ورود به بخش</Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="hall-section hall-recent">
        <div className="hall-section-heading"><span>OFFICIAL ANNOUNCEMENTS</span><h2>آخرین اطلاعیه‌ها</h2></div>
        {announcements.length ? (
          <div className="hall-recent-list">
            {announcements.map((item) => (
              <article key={item.id}>
                <div><strong>{item.title || "اطلاعیه رسمی"}</strong><span>{item.summary || "برای مشاهده جزئیات اطلاعیه وارد بخش اخبار شوید."}</span></div>
                {item.published_at || item.created_at ? <time dateTime={item.published_at || item.created_at || undefined}>{new Date(item.published_at || item.created_at || "").toLocaleDateString("fa-IR")}</time> : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>{feed.error ? "اتصال محتوای عمومی هنوز آماده نیست." : "اطلاعیه عمومی منتشرشده‌ای وجود ندارد."}</strong>
            <span>پس از اتصال سازمان عمومی و انتشار محتوا از پنل مدیریتی، اطلاعیه‌های تأییدشده در این قسمت نمایش داده می‌شوند.</span>
          </div>
        )}
      </section>

      <footer className="hall-footer">
        <span>METATYA SPORTS OS</span>
        <span>درگاه عمومی سامانه مدیریت ورزشی استان ایلام</span>
        <Link href="/login">ورود مدیران</Link>
      </footer>
    </main>
  );
}
