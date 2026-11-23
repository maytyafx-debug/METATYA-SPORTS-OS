"use client";

import { useEffect, useState } from "react";

type FeedItem = {
  item_type: "event" | "result"; item_id: string; title: string;
  sport_type: string | null; event_date: string; location: string | null;
  score: number | null; rank: number | null; published_at: string | null;
};
type Announcement = {
  id: string; title: string; summary: string; category: "news" | "notice" | "general";
  starts_at: string | null; published_at: string | null;
};

export default function PublicSportsFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-feed", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("feed unavailable");
        return response.json();
      })
      .then((payload: { items?: FeedItem[]; announcements?: Announcement[] }) => {
        if (active) {
          setItems(payload.items ?? []);
          setAnnouncements(payload.announcements ?? []);
        }
      })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="public-empty-state"><strong>در حال دریافت اطلاعات رسمی…</strong></div>;
  if (unavailable) return <div className="public-empty-state"><strong>محتوای رسمی در حال حاضر در دسترس نیست.</strong><small>اتصال درگاه عمومی یا سرویس انتشار هنوز تکمیل نشده است.</small></div>;

  return (
    <div className="public-feed-list" aria-live="polite">
      <section className="public-feed-group">
        <h3>اخبار و اطلاعیه‌های رسمی</h3>
        {announcements.length === 0 ? <p className="public-feed-muted">هنوز خبر یا اطلاعیه تأییدشده‌ای منتشر نشده است.</p> : announcements.map((item) => (
          <article className="public-feed-card" key={item.id}>
            <span className="public-eyebrow">{item.category === "news" ? "خبر رسمی" : item.category === "notice" ? "اطلاعیه رسمی" : "اطلاع‌رسانی"}</span>
            <strong>{item.title}</strong><p>{item.summary}</p>
            {item.starts_at && <small>زمان اجرا/نمایش: {new Date(item.starts_at).toLocaleString("fa-IR")}</small>}
          </article>
        ))}
      </section>
      <section className="public-feed-group">
        <h3>تقویم، رویدادها و نتایج</h3>
        {items.length === 0 ? <p className="public-feed-muted">هنوز رویداد یا نتیجه تأییدشده‌ای منتشر نشده است.</p> : items.map((item) => (
          <article className="public-feed-card" key={item.item_type + item.item_id}>
            <span className="public-eyebrow">{item.item_type === "event" ? "رویداد رسمی" : "نتیجه تأییدشده"}</span>
            <strong>{item.title}</strong>
            <p>{item.sport_type || "رشته ورزشی"} · {new Date(item.event_date).toLocaleDateString("fa-IR")} · {item.location || "محل اعلام نشده"}</p>
            {item.item_type === "result" && <small>امتیاز: {item.score ?? "—"} · رتبه: {item.rank ?? "—"}</small>}
          </article>
        ))}
      </section>
    </div>
  );
}
