"use client";

import { useEffect, useState } from "react";
import { formatSportsDate, formatSportsDateTime } from "@/lib/sports/date-time";

type FeedItem = {
  item_type: "event" | "result"; item_id: string; title: string;
  sport_type: string | null; event_date: string; location: string | null;
  score: number | null; rank: number | null; published_at: string | null;
};
type Announcement = {
  id: string; title: string; summary: string; category: "news" | "notice" | "general";
  starts_at: string | null; published_at: string | null;
};
type DirectoryEntry = {
  id: string; entry_type: "club" | "facility"; name: string; sport_type: string | null;
  city: string; public_address: string | null; public_phone: string | null;
  website_url: string | null; description: string | null;
};
type Honor = {
  id: string; honor_type: "championship" | "cup" | "medal" | "title" | "achievement";
  title: string; competition_name: string | null; sport_type: string | null;
  achievement_year: number; achievement_level: string | null; description: string | null;
  image_url: string | null; recipient_display: string | null;
};

const honorLabels: Record<Honor["honor_type"], string> = {
  championship: "قهرمانی", cup: "جام و کاپ", medal: "مدال", title: "عنوان", achievement: "دستاورد",
};
const levelLabels: Record<string, string> = {
  local: "شهرستانی", provincial: "استانی", national: "کشوری", international: "بین‌المللی",
};

type PublicFeedPayload = {
  items?: FeedItem[];
  announcements?: Announcement[];
  directory?: DirectoryEntry[];
  honors?: Honor[];
};

// All public sections share one feed response; deduplicate requests across component instances.
let cachedPublicFeed: { expiresAt: number; payload: PublicFeedPayload } | null = null;
let publicFeedRequest: Promise<PublicFeedPayload> | null = null;

function loadPublicSportsFeed(): Promise<PublicFeedPayload> {
  if (cachedPublicFeed && cachedPublicFeed.expiresAt > Date.now()) {
    return Promise.resolve(cachedPublicFeed.payload);
  }
  if (!publicFeedRequest) {
    publicFeedRequest = fetch("/api/public/sports-feed", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("feed unavailable");
        return await response.json() as PublicFeedPayload;
      })
      .then((payload) => {
        cachedPublicFeed = { expiresAt: Date.now() + 30_000, payload };
        return payload;
      })
      .finally(() => {
        publicFeedRequest = null;
      });
  }
  return publicFeedRequest;
}

export default function PublicSportsFeed({ section = "all", sportType }: { section?: "all" | "news" | "calendar" | "results" | "directory" | "honors"; sportType?: string }) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [honors, setHonors] = useState<Honor[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    loadPublicSportsFeed()
      .then((payload) => {
        if (active) {
          setItems(payload.items ?? []);
          setAnnouncements(payload.announcements ?? []);
          setDirectory(payload.directory ?? []);
          setHonors(payload.honors ?? []);
        }
      })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="public-empty-state"><strong>در حال دریافت اطلاعات رسمی…</strong></div>;
  if (unavailable) return <div className="public-empty-state"><strong>محتوای رسمی در دسترس نیست.</strong><small>اتصال سرویس انتشار عمومی هنوز در محیط اجرا پیکربندی نشده است.</small></div>;

  const matchesSport = (value: string | null) => {
    if (!sportType) return true;
    const normalized = (value ?? "").trim().toLocaleLowerCase("fa");
    if (sportType === "فوتبال") return normalized.includes("فوتبال") || normalized.includes("football");
    return normalized === sportType.trim().toLocaleLowerCase("fa");
  };
  const events = items.filter((item) => item.item_type === "event" && matchesSport(item.sport_type));
  const results = items.filter((item) => item.item_type === "result" && matchesSport(item.sport_type));
  const visibleDirectory = directory.filter((entry) => matchesSport(entry.sport_type));
  const visibleHonors = honors.filter((honor) => matchesSport(honor.sport_type));

  if (section === "honors") return (
    <div className="public-honors-grid">
      {visibleHonors.length === 0 ? <div className="public-empty-state"><strong>هنوز افتخار تأییدشده‌ای برای نمایش ثبت نشده است.</strong><small>پس از ثبت و تأیید جام‌ها، کاپ‌ها، مدال‌ها و عناوین قهرمانی، ویترین به‌صورت خودکار به‌روزرسانی می‌شود.</small></div> : visibleHonors.map((honor) => (
        <article className="public-honor-card" key={honor.id}>
          {honor.image_url ? <img className="public-honor-image" src={honor.image_url} alt={honor.title} loading="lazy" /> : <div className="public-honor-placeholder" aria-hidden="true"><span>🏆</span><small>ILAM SPORTS HONORS</small></div>}
          <div className="public-honor-content">
            <span className="public-honor-type">{honorLabels[honor.honor_type]}</span>
            <h3>{honor.title}</h3>
            {honor.competition_name && <p>{honor.competition_name}</p>}
            <div className="public-honor-meta"><span>{honor.sport_type || "رشته ورزشی"}</span><span>{honor.achievement_year}</span>{honor.achievement_level && <span>{levelLabels[honor.achievement_level] || honor.achievement_level}</span>}</div>
            {honor.description && <small>{honor.description}</small>}
            {honor.recipient_display && <strong className="public-honor-recipient">{honor.recipient_display}</strong>}
          </div>
        </article>
      ))}
    </div>
  );

  if (section === "news") return (
    <div className="public-feed-list">
      {announcements.length === 0 ? <p className="public-feed-muted">هنوز خبر یا اطلاعیه تأییدشده‌ای منتشر نشده است.</p> : announcements.map((item) => (
        <article className="public-feed-card" key={item.id}>
          <span className="public-eyebrow">{item.category === "news" ? "خبر رسمی" : item.category === "notice" ? "اطلاعیه رسمی" : "اطلاع‌رسانی"}</span>
          <strong>{item.title}</strong><p>{item.summary}</p>
          {item.starts_at && <small>زمان اجرا/نمایش: {formatSportsDateTime(item.starts_at)}</small>}
        </article>
      ))}
    </div>
  );

  if (section === "calendar") return (
    <div className="public-feed-list">
      {events.length === 0 ? <p className="public-feed-muted">در حال حاضر رویداد یا مسابقه منتشرشده‌ای در تقویم وجود ندارد.</p> : (
        <div className="public-table-wrap"><table className="public-data-table">
          <thead><tr><th>رویداد / مسابقه</th><th>رشته</th><th>تاریخ</th><th>محل برگزاری</th></tr></thead>
          <tbody>{events.map((item) => <tr key={item.item_id}><td>{item.title}</td><td>{item.sport_type || "—"}</td><td>{formatSportsDate(item.event_date)}</td><td>{item.location || "اعلام نشده"}</td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );

  if (section === "results") return (
    <div className="public-feed-list">
      {results.length === 0 ? <p className="public-feed-muted">هنوز نتیجه‌ای برای انتشار عمومی تأیید نشده است.</p> : (
        <div className="public-table-wrap"><table className="public-data-table">
          <thead><tr><th>مسابقه</th><th>رشته</th><th>تاریخ</th><th>امتیاز</th><th>رتبه</th></tr></thead>
          <tbody>{results.map((item) => <tr key={item.item_id}><td>{item.title}</td><td>{item.sport_type || "—"}</td><td>{formatSportsDate(item.event_date)}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td></tr>)}</tbody>
        </table></div>
      )}
      <small className="public-data-note">نتایج فقط پس از انتشار رسمی نمایش داده می‌شوند؛ اطلاعات هویتی ورزشکاران در این جدول ارائه نمی‌شود.</small>
    </div>
  );

  if (section === "directory") return (
    <div className="public-feed-list">
      {visibleDirectory.length === 0 ? <p className="public-feed-muted">هنوز باشگاه یا مرکز ورزشی برای نمایش عمومی منتشر نشده است.</p> : visibleDirectory.map((entry) => (
        <article className="public-feed-card" key={entry.id}>
          <span className="public-eyebrow">{entry.entry_type === "club" ? "باشگاه ورزشی" : "مرکز ورزشی"}</span>
          <strong>{entry.name}</strong><p>{entry.city} · {entry.sport_type || "رشته‌های ورزشی"}</p>
          {entry.description && <p>{entry.description}</p>}
          {entry.public_address && <small>نشانی: {entry.public_address}</small>}
          <div className="public-directory-links">
            {entry.public_phone && <a href={`tel:${entry.public_phone}`}>تماس: {entry.public_phone}</a>}
            {entry.website_url && <a href={entry.website_url} target="_blank" rel="noreferrer">وب‌سایت</a>}
          </div>
        </article>
      ))}
    </div>
  );

  return <div className="public-feed-list">
    <section className="public-feed-group"><h3>اخبار و اطلاعیه‌ها</h3>{announcements.slice(0, 3).map((item) => <article className="public-feed-card" key={item.id}><strong>{item.title}</strong><p>{item.summary}</p></article>)}</section>
    <section className="public-feed-group"><h3>رویدادهای پیش‌رو و منتشرشده</h3>{events.slice(0, 3).map((item) => <article className="public-feed-card" key={item.item_id}><strong>{item.title}</strong><p>{item.sport_type || "رشته ورزشی"} · {formatSportsDate(item.event_date)} · {item.location || "محل اعلام نشده"}</p></article>)}</section>
  </div>;
}
