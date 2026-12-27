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
  published_at?: string | null;
  created_at?: string | null;
};
type DirectoryEntry = {
  id: string;
  name?: string | null;
  city?: string | null;
  sport_type?: string | null;
  entry_type?: string | null;
  description?: string | null;
};
type PublicBoardMember = {
  member_id: string;
  full_name: string;
  position_title: string;
  start_date: string;
  image_url: string | null;
};
type PublicFeed = {
  items?: unknown[];
  announcements?: FeedAnnouncement[];
  directory?: DirectoryEntry[];
  honors?: unknown[];
  error?: string;
};

async function loadPublicBoard(): Promise<PublicBoardMember[]> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000";
  try {
    const response = await fetch(new URL("/api/public/sports-board", base), { cache: "no-store" });
    if (!response.ok) return [];
    const payload = await response.json() as { members?: PublicBoardMember[] };
    return payload.members ?? [];
  } catch {
    return [];
  }
}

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

export default async function PublicWebsitePage() {
  const [feed, boardMembers] = await Promise.all([loadPublicFeed(), loadPublicBoard()]);
  const announcements = (feed.announcements ?? []).slice(0, 4);
  const directory = (feed.directory ?? []).slice(0, 6);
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
          <a href="#board">اعضای هیئت‌رئیسه</a>
          <a href="#announcements">اخبار</a>
          <a href="#directory">باشگاه‌ها</a>
          <Link href="/hall-of-fame">تالار افتخارات</Link>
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

      <section className="hall-section hall-recent" id="board">
        <div className="hall-section-heading"><span>BOARD GOVERNANCE</span><h2>معرفی اعضای هیئت‌رئیسه</h2></div>
        {boardMembers.length ? (
          <div className="hall-grid">
            {boardMembers.map((member) => (
              <article className="hall-card" key={member.member_id + member.position_title}>
                <div className="hall-card-content" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10 }}>
                  {member.image_url ? (
                    <img src={member.image_url} alt={`تصویر ${member.full_name}`} loading="lazy"
                      style={{ width: 112, height: 112, borderRadius: "50%", objectFit: "cover" }} />
                  ) : (
                    <div aria-hidden="true" style={{ width: 112, height: 112, borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--surface-muted, #e9edf2)", color: "var(--text-primary, #263445)", fontSize: 36, fontWeight: 700 }}>
                      {member.full_name.trim().slice(0, 1)}
                    </div>
                  )}
                  <span className="hall-discipline">{member.position_title}</span>
                  <h3>{member.full_name}</h3>
                  <small>شروع مسئولیت: {new Date(member.start_date + "T00:00:00").toLocaleDateString("fa-IR")}</small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>فهرست عمومی هیئت‌رئیسه هنوز منتشر نشده است.</strong>
            <span>پس از تأیید نمایش عمومی هر مسئولیت در پنل مدیریت، اطلاعات آن در این بخش قرار می‌گیرد.</span>
          </div>
        )}
      </section>

      <section className="hall-section" id="announcements">
        <div className="hall-section-heading"><span>OFFICIAL ANNOUNCEMENTS</span><h2>آخرین اخبار و اطلاعیه‌ها</h2></div>
        {announcements.length ? (
          <div className="hall-recent-list">
            {announcements.map((item) => (
              <article key={item.id}>
                <div><strong>{item.title || "اطلاعیه رسمی"}</strong><span>{item.summary || "جزئیات این اطلاعیه در محتوای رسمی هیئت ثبت شده است."}</span></div>
                {item.published_at || item.created_at ? <time dateTime={item.published_at || item.created_at || undefined}>{new Date(item.published_at || item.created_at || "").toLocaleDateString("fa-IR")}</time> : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>{feed.error ? "اتصال محتوای عمومی هنوز آماده نیست." : "اطلاعیه عمومی منتشرشده‌ای وجود ندارد."}</strong>
            <span>اطلاعیه‌های تأییدشده پس از انتشار از پنل مدیریتی در این قسمت نمایش داده می‌شوند.</span>
          </div>
        )}
      </section>

      <section className="hall-section hall-recent" id="directory">
        <div className="hall-section-heading"><span>SPORTS DIRECTORY</span><h2>باشگاه‌ها و مراکز ورزشی</h2></div>
        {directory.length ? (
          <div className="hall-grid">
            {directory.map((entry) => (
              <article className="hall-card" key={entry.id}>
                <div className="hall-card-content">
                  <span className="hall-discipline">{entry.sport_type || "مجموعه ورزشی"}</span>
                  <h3>{entry.name || "مرکز ورزشی"}</h3>
                  {entry.city && <strong>{entry.city}</strong>}
                  {entry.description && <p>{entry.description}</p>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>{feed.error ? "فهرست مراکز در دسترس نیست." : "مرکز عمومی برای نمایش ثبت نشده است."}</strong>
            <span>فقط مراکز تأییدشده و مجاز برای انتشار عمومی در این بخش نمایش داده می‌شوند.</span>
          </div>
        )}
      </section>

      <section className="hall-section hall-recent">
        <div className="hall-section-heading"><span>PUBLIC SERVICES</span><h2>خدمات عمومی</h2></div>
        <div className="hall-grid">
          <article className="hall-card"><div className="hall-card-content"><span className="hall-discipline">HALL OF FAME</span><h3>تالار افتخارات</h3><p>قهرمانان، مدال‌ها و دستاوردهای تأییدشده هیئت.</p><Link className="button button-quiet" href="/hall-of-fame">مشاهده تالار</Link></div></article>
          <article className="hall-card"><div className="hall-card-content"><span className="hall-discipline">ATHLETE SERVICES</span><h3>ورود ورزشکاران</h3><p>دسترسی به خدمات و پرونده شخصی ورزشکاران.</p><Link className="button button-quiet" href="/login?next=%2Fportal%2Faccount">ورود ورزشکار</Link></div></article>
        </div>
      </section>

      <footer className="hall-footer">
        <span>METATYA SPORTS OS</span>
        <span>درگاه عمومی سامانه مدیریت ورزشی استان ایلام</span>
        <Link href="/login">ورود مدیران</Link>
      </footer>
    </main>
  );
}
