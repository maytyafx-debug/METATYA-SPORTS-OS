"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

type GalleryItem = {
  id: string; gallery_section: "important-event" | "competition" | "results"; caption: string | null; event_description: string | null;
  caption_position: "below" | "overlay-top" | "overlay-center" | "overlay-bottom";
  alt_text: string; image_url: string;
  created_at: string; event_id: string;
  event: { title: string; event_date: string; location: string | null };
};

export default function PublicSportsGallery({ limit, initialSection = "all" }: { limit?: number; initialSection?: "all" | GalleryItem["gallery_section"] }) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [section, setSection] = useState<"all" | GalleryItem["gallery_section"]>(initialSection);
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
  if (!items.length) return <div className="public-empty-state"><strong>هنوز تصویری در گالری رسمی منتشر نشده است.</strong><small>تصاویر رویدادهای مهم، مسابقات و نتایج پس از ثبت و انتشار مدیران اینجا نمایش داده می‌شوند.</small></div>;

  const filteredItems = section === "all" ? items : items.filter(item => item.gallery_section === section);
  const tabs: { value: "all" | GalleryItem["gallery_section"]; label: string }[] = [
    { value: "all", label: "همه تصاویر" },
    { value: "important-event", label: "رویدادهای مهم" },
    { value: "competition", label: "تصاویر مسابقات" },
    { value: "results", label: "نتایج مسابقات" },
  ];

  return <>
    <div className="public-gallery-tabs" role="group" aria-label="دسته‌بندی گالری">
      {tabs.map(tab => <button key={tab.value} type="button" className={section === tab.value ? "active" : ""} aria-pressed={section === tab.value} onClick={() => setSection(tab.value)}>{tab.label}</button>)}
    </div>
    {filteredItems.length ? <div className="public-gallery-grid">
    {filteredItems.slice(0, limit ?? filteredItems.length).map(item => {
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
          <small>{item.gallery_section === "important-event" ? "رویداد مهم" : item.gallery_section === "results" ? "تصاویر نتایج" : "تصاویر مسابقه"}</small>
          {!overlay && <><strong>{item.caption || item.event.title}</strong>{item.event_description && <p>{item.event_description}</p>}</>}
          <span>{item.event.title} · {new Date(item.event.event_date).toLocaleDateString("fa-IR")}</span>
          {item.event.location && <small>{item.event.location}</small>}
        </div>
      </article>;
    })}
  </div> : <div className="public-empty-state"><strong>در این دسته هنوز تصویری منتشر نشده است.</strong><small>تصاویر پس از ثبت و تأیید مدیر در این قسمت قرار می‌گیرند.</small></div>}
  </>;
}
