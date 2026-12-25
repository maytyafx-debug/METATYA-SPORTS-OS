"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

type GalleryItem = {
  id: string; caption: string | null; event_description: string | null;
  caption_position: "below" | "overlay-top" | "overlay-center" | "overlay-bottom";
  alt_text: string; image_url: string;
  created_at: string; event_id: string;
  event: { title: string; event_date: string; location: string | null };
};

export default function PublicSportsGallery({ limit }: { limit?: number }) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-gallery", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("gallery unavailable");
        return response.json() as Promise<{ items?: GalleryItem[] }>;
      })
      .then(payload => { if (active) setItems(payload.items ?? []); })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="public-empty-state"><strong>در حال دریافت تصاویر رسمی…</strong></div>;
  if (unavailable) return <div className="public-empty-state"><strong>گالری تصاویر فعلاً در دسترس نیست.</strong><small>پس از فعال‌سازی سرویس گالری، تصاویر منتشرشده اینجا نمایش داده می‌شوند.</small></div>;
  if (!items.length) return <div className="public-empty-state"><strong>هنوز تصویری از رویدادهای تکمیل‌شده منتشر نشده است.</strong><small>مدیران می‌توانند تصاویر رسمی هر مسابقه را از پنل مدیریت بارگذاری و پس از بررسی منتشر کنند.</small></div>;

  return <div className="public-gallery-grid">
    {items.slice(0, limit ?? items.length).map(item => {
      const overlay = item.caption_position !== "below";
      return <article className="public-gallery-card" key={item.id}>
        <a className="public-gallery-image-link" href={item.image_url} target="_blank" rel="noreferrer" aria-label={item.alt_text}>
          <Image src={item.image_url} alt={item.alt_text} width={900} height={620} unoptimized loading="lazy" />
          {overlay && <div className={`public-gallery-overlay ${item.caption_position}`}>
            <strong>{item.caption || item.event.title}</strong>
            {item.event_description && <p>{item.event_description}</p>}
          </div>}
        </a>
        <div className="public-gallery-caption">
          {!overlay && <><strong>{item.caption || item.event.title}</strong>{item.event_description && <p>{item.event_description}</p>}</>}
          <span>{item.event.title} · {new Date(item.event.event_date).toLocaleDateString("fa-IR")}</span>
          {item.event.location && <small>{item.event.location}</small>}
        </div>
      </article>;
    })}
  </div>;
}
