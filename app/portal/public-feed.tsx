"use client";

import { useEffect, useState } from "react";

type FeedItem = {
  item_type: "event" | "result";
  item_id: string;
  title: string;
  sport_type: string | null;
  event_date: string;
  location: string | null;
  score: number | null;
  rank: number | null;
  published_at: string | null;
};

export default function PublicSportsFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-feed", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("feed unavailable");
        return response.json();
      })
      .then((payload: { items?: FeedItem[] }) => {
        if (active) setItems(payload.items ?? []);
      })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="public-feed-list" aria-live="polite">
      {loading ? <div className="public-empty-state"><strong>در حال دریافت اطلاعات رسمی…</strong></div> :
        unavailable ? <div className="public-empty-state"><strong>محتوای رسمی در حال حاضر در دسترس نیست.</strong><small>اتصال درگاه عمومی یا سرویس انتشار هنوز تکمیل نشده است.</small></div> :
        items.length === 0 ? <div className="public-empty-state"><span className="public-empty-icon">✓</span><strong>هنوز محتوای تأییدشده‌ای منتشر نشده است.</strong><small>پس از تأیید مسئول مربوط، رویدادها و نتایج در همین بخش نمایش داده می‌شوند.</small></div> :
        items.map((item) => (
          <article className="public-feed-card" key={item.item_type + item.item_id}>
            <span className="public-eyebrow">{item.item_type === "event" ? "رویداد رسمی" : "نتیجه تأییدشده"}</span>
            <strong>{item.title}</strong>
            <p>{item.sport_type || "رشته ورزشی"} · {new Date(item.event_date).toLocaleDateString("fa-IR")} · {item.location || "محل اعلام نشده"}</p>
            {item.item_type === "result" && <small>امتیاز: {item.score ?? "—"} · رتبه: {item.rank ?? "—"}</small>}
          </article>
        ))
      }
    </div>
  );
}
