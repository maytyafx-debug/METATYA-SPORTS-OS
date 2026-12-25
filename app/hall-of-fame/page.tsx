import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "تالار افتخارات استان ایلام | METATYA SPORTS OS",
  description: "آمار یکپارچه مدال‌ها، قهرمانی‌ها، جام‌ها و دستاوردهای ورزشی استان ایلام",
};

type HonorType = "championship" | "cup" | "medal" | "title" | "achievement";
type Champion = {
  id: string;
  athlete_name: string;
  display_title: string;
  discipline_name: string;
  image_url: string | null;
  biography: string | null;
  medal_type: "gold" | "silver" | "bronze" | null;
  honor_type?: HonorType | null;
  competition_name?: string | null;
  achievement_level?: string | null;
  achievement_year?: number;
  subject_kind?: "person" | "team";
  achievement_date: string;
};
type CountRow = { name: string; count: number };
type HallPayload = {
  champions: Champion[];
  medalCounts: { gold: number; silver: number; bronze: number };
  recentHonors: Champion[];
  stats?: {
    totalHonors: number;
    totalMedals: number;
    titleAndCupCount: number;
    disciplineCount: number;
    honorTypeCounts: CountRow[];
    sportCounts: CountRow[];
    yearCounts: { year: number; count: number }[];
  };
  error?: string;
};

async function loadHall(): Promise<HallPayload> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000";
  try {
    const response = await fetch(new URL("/api/sports/hall-of-fame", base), { cache: "no-store" });
    if (!response.ok) return { champions: [], medalCounts: { gold: 0, silver: 0, bronze: 0 }, recentHonors: [], error: "data-unavailable" };
    return await response.json() as HallPayload;
  } catch {
    return { champions: [], medalCounts: { gold: 0, silver: 0, bronze: 0 }, recentHonors: [], error: "data-unavailable" };
  }
}

const medalLabels: Record<NonNullable<Champion["medal_type"]>, string> = {
  gold: "طلا", silver: "نقره", bronze: "برنز",
};
const honorLabels: Record<HonorType, string> = {
  championship: "قهرمانی", cup: "جام و کاپ", medal: "مدال", title: "عنوان", achievement: "دستاورد",
};
const levelLabels: Record<string, string> = {
  local: "شهرستانی", provincial: "استانی", national: "کشوری", international: "بین‌المللی",
};

export default async function HallOfFamePage() {
  const data = await loadHall();
  const stats = data.stats;
  const number = (value: number) => value.toLocaleString("fa-IR");
  return (
    <main className="hall-page" dir="rtl">
      <header className="hall-header">
        <Link href="/public" className="hall-brand">METATYA <span>SPORTS OS</span></Link>
        <nav aria-label="ناوبری تالار"><Link href="/public">وب‌سایت عمومی</Link><Link href="/login">ورود مدیران</Link></nav>
      </header>

      <section className="hall-hero">
        <span className="hall-kicker">PROVINCE-WIDE HALL OF FAME</span>
        <h1>تالار افتخارات استان ایلام</h1>
        <p>ویترین یکپارچه افتخارات ثبت‌شده و تأییدشده استان؛ از مدال‌ها و جام‌ها تا قهرمانی‌ها، عناوین و دستاوردهای رشته‌های ورزشی.</p>

        <div className="hall-overview-stats" aria-label="آمار کل افتخارات استان">
          <article><span>مجموع افتخارات تأییدشده</span><strong>{number(stats?.totalHonors ?? 0)}</strong></article>
          <article><span>مجموع مدال‌ها</span><strong>{number(stats?.totalMedals ?? 0)}</strong></article>
          <article><span>قهرمانی، جام و عنوان</span><strong>{number(stats?.titleAndCupCount ?? 0)}</strong></article>
          <article><span>رشته‌های دارای افتخار</span><strong>{number(stats?.disciplineCount ?? 0)}</strong></article>
        </div>

        <div className="hall-stats" aria-label="تفکیک مدال‌های تأییدشده">
          <article><span>طلا</span><strong>{number(data.medalCounts.gold)}</strong></article>
          <article><span>نقره</span><strong>{number(data.medalCounts.silver)}</strong></article>
          <article><span>برنز</span><strong>{number(data.medalCounts.bronze)}</strong></article>
        </div>
        <small className="hall-data-note">آمار بر پایه رکوردهای منتشرشده و تأییدشده محاسبه می‌شود؛ هر افتخار تیمی یک بار شمرده می‌شود.</small>
      </section>

      <section className="hall-section">
        <div className="hall-section-heading"><span>HONORS BY DISCIPLINE</span><h2>افتخارات به تفکیک رشته ورزشی</h2></div>
        {stats?.sportCounts?.length ? (
          <div className="hall-breakdown-grid">
            {stats.sportCounts.map((item) => (
              <article className="hall-breakdown-card" key={item.name}>
                <span>{item.name}</span><strong>{number(item.count)}</strong><small>رکورد افتخار</small>
              </article>
            ))}
          </div>
        ) : <p className="hall-recent-empty">هنوز داده کافی برای تفکیک رشته‌ها منتشر نشده است.</p>}
      </section>

      <section className="hall-section hall-breakdowns">
        <div>
          <div className="hall-section-heading"><span>HONOR CATEGORIES</span><h2>انواع افتخار ثبت‌شده</h2></div>
          {stats?.honorTypeCounts?.length ? (
            <div className="hall-breakdown-list">
              {stats.honorTypeCounts.map((item) => (
                <article key={item.name}>
                  <span>{honorLabels[item.name as HonorType] ?? item.name}</span><strong>{number(item.count)}</strong>
                </article>
              ))}
            </div>
          ) : <p className="hall-recent-empty">تفکیک نوع افتخار در داده‌های منتشرشده موجود نیست.</p>}
        </div>
        <div>
          <div className="hall-section-heading"><span>YEARLY RECORD</span><h2>روند افتخارات در سال‌ها</h2></div>
          {stats?.yearCounts?.length ? (
            <div className="hall-breakdown-list">
              {stats.yearCounts.map((item) => (
                <article key={item.year}>
                  <span>{number(item.year)}</span><strong>{number(item.count)}</strong>
                </article>
              ))}
            </div>
          ) : <p className="hall-recent-empty">هنوز آمار سالانه‌ای برای نمایش وجود ندارد.</p>}
        </div>
      </section>

      <section className="hall-section">
        <div className="hall-section-heading"><span>CHAMPIONS & TEAMS</span><h2>قهرمانان و تیم‌های افتخارآفرین</h2></div>
        {data.champions.length ? (
          <div className="hall-grid">
            {data.champions.map((champion) => (
              <article className="hall-card" key={champion.id}>
                {champion.image_url ? <Image src={champion.image_url} alt={champion.athlete_name} width={640} height={400} unoptimized loading="lazy" /> : <div className="hall-card-placeholder" aria-hidden="true">✦</div>}
                <div className="hall-card-content">
                  <span className="hall-discipline">{champion.discipline_name}</span>
                  <h3>{champion.athlete_name}</h3>
                  <strong>{champion.display_title}</strong>
                  {champion.competition_name && <p>مسابقه: {champion.competition_name}</p>}
                  {champion.biography && <p>{champion.biography}</p>}
                  <div className="hall-card-meta">
                    {champion.honor_type && <span>{honorLabels[champion.honor_type]}</span>}
                    {champion.medal_type && <span>مدال {medalLabels[champion.medal_type]}</span>}
                    {champion.achievement_level && <span>{levelLabels[champion.achievement_level] ?? champion.achievement_level}</span>}
                    {champion.achievement_year && <span>{number(champion.achievement_year)}</span>}
                    {champion.subject_kind === "team" && <span>افتخار تیمی</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hall-empty" role="status">
            <strong>{data.error ? "اطلاعات تالار افتخارات در دسترس نیست." : "هنوز افتخار تأییدشده‌ای برای نمایش ثبت نشده است."}</strong>
            <span>{data.error ? "پس از آماده‌شدن اتصال داده، محتوای تأییدشده این بخش نمایش داده می‌شود." : "قهرمانان و تیم‌ها پس از ثبت، بررسی و انتشار رسمی در این بخش دیده خواهند شد."}</span>
          </div>
        )}
      </section>

      <section className="hall-section hall-recent">
        <div className="hall-section-heading"><span>LATEST HONORS</span><h2>آخرین افتخارات استان</h2></div>
        {data.recentHonors.length ? (
          <div className="hall-recent-list">
            {data.recentHonors.map((item) => (
              <article key={item.id}>
                <div><strong>{item.display_title}</strong><span>{item.athlete_name} · {item.discipline_name}{item.honor_type ? " · " + (honorLabels[item.honor_type] ?? item.honor_type) : ""}</span></div>
                <time dateTime={item.achievement_date}>{new Date(item.achievement_date + "T12:00:00").toLocaleDateString("fa-IR")}</time>
              </article>
            ))}
          </div>
        ) : <p className="hall-recent-empty">افتخار تأییدشده‌ای برای نمایش وجود ندارد.</p>}
      </section>
      <footer className="hall-footer"><span>METATYA SPORTS OS</span><span>تالار افتخارات رسمی ورزش استان ایلام</span></footer>
    </main>
  );
}
