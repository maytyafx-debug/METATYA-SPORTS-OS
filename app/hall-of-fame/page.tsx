import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "تالار افتخارات | METATYA SPORTS OS",
  description: "نمایش قهرمانان و افتخارات تأییدشده هیئت ورزشی",
};

type Champion = {
  id: string;
  athlete_name: string;
  display_title: string;
  discipline_name: string;
  image_url: string | null;
  biography: string | null;
  medal_type: "gold" | "silver" | "bronze" | null;
  achievement_date: string;
};
type HallPayload = {
  champions: Champion[];
  medalCounts: { gold: number; silver: number; bronze: number };
  recentHonors: Champion[];
  error?: string;
};

async function loadHall(): Promise<HallPayload> {
  // Netlify's URL points at the primary site URL even for Deploy Previews.
  // Prefer the deploy-specific URL so the server fetch stays on this preview.
  const base = process.env.DEPLOY_PRIME_URL || process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000";
  const origin = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  try {
    const response = await fetch(new URL("/api/sports/hall-of-fame", origin), { cache: "no-store" });
    if (!response.ok) return { champions: [], medalCounts: { gold: 0, silver: 0, bronze: 0 }, recentHonors: [], error: "data-unavailable" };
    return await response.json() as HallPayload;
  } catch {
    return { champions: [], medalCounts: { gold: 0, silver: 0, bronze: 0 }, recentHonors: [], error: "data-unavailable" };
  }
}

const medalLabels: Record<NonNullable<Champion["medal_type"]>, string> = {
  gold: "طلا",
  silver: "نقره",
  bronze: "برنز",
};

export default async function HallOfFamePage() {
  const data = await loadHall();
  return (
    <main className="hall-page" dir="rtl">
      <header className="hall-header">
        <Link href="/public" className="hall-brand">METATYA <span>SPORTS OS</span></Link>
        <nav aria-label="ناوبری تالار"><Link href="/public">وب‌سایت عمومی</Link><Link href="/login">ورود مدیران</Link></nav>
      </header>
      <section className="hall-hero">
        <span className="hall-kicker">HALL OF FAME</span>
        <h1>تالار افتخارات</h1>
        <p>روایت قهرمانان و دستاوردهایی که پس از بررسی و تأیید رسمی در ویترین هیئت ثبت شده‌اند.</p>
        <div className="hall-stats" aria-label="شمارنده مدال‌های تأییدشده">
          <article><span>طلا</span><strong>{data.medalCounts.gold.toLocaleString("fa-IR")}</strong></article>
          <article><span>نقره</span><strong>{data.medalCounts.silver.toLocaleString("fa-IR")}</strong></article>
          <article><span>برنز</span><strong>{data.medalCounts.bronze.toLocaleString("fa-IR")}</strong></article>
        </div>
      </section>
      <section className="hall-section">
        <div className="hall-section-heading"><span>CHAMPIONS</span><h2>قهرمانان</h2></div>
        {data.champions.length ? (
          <div className="hall-grid">
            {data.champions.map((champion) => (
              <article className="hall-card" key={champion.id}>
                {champion.image_url ? <Image src={champion.image_url} alt={champion.athlete_name} width={640} height={400} unoptimized loading="lazy" /> : <div className="hall-card-placeholder" aria-hidden="true">✦</div>}
                <div className="hall-card-content">
                  <span className="hall-discipline">{champion.discipline_name}</span>
                  <h3>{champion.athlete_name}</h3>
                  <strong>{champion.display_title}</strong>
                  {champion.biography && <p>{champion.biography}</p>}
                  {champion.medal_type && <span className="hall-medal">{medalLabels[champion.medal_type]}</span>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>{data.error ? "اطلاعات تالار افتخارات در دسترس نیست." : "هنوز افتخار تأییدشده‌ای برای نمایش ثبت نشده است."}</strong>
            <span>{data.error ? "پس از آماده‌شدن اتصال داده، محتوای تأییدشده این بخش نمایش داده می‌شود." : "قهرمانان پس از ثبت و تأیید در سامانه مدیریتی در این بخش دیده خواهند شد."}</span>
          </div>
        )}
      </section>
      <section className="hall-section hall-recent">
        <div className="hall-section-heading"><span>LATEST HONORS</span><h2>آخرین افتخارات هیئت</h2></div>
        {data.recentHonors.length ? (
          <div className="hall-recent-list">
            {data.recentHonors.map((item) => (
              <article key={item.id}>
                <div><strong>{item.display_title}</strong><span>{item.athlete_name} · {item.discipline_name}</span></div>
                <time dateTime={item.achievement_date}>{new Date(item.achievement_date + "T12:00:00").toLocaleDateString("fa-IR")}</time>
              </article>
            ))}
          </div>
        ) : <p className="hall-recent-empty">افتخار تأییدشده‌ای برای نمایش وجود ندارد.</p>}
      </section>
      <footer className="hall-footer"><span>METATYA SPORTS OS</span><span>تالار افتخارات رسمی هیئت</span></footer>
    </main>
  );
}
