"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

type FeedItem = {
  item_type: "event" | "result"; item_id: string; event_id?: string | null; title: string;
  sport_type: string | null; event_date: string; location: string | null;
  score: number | null; rank: number | null; published_at: string | null;
  member_name?: string | null; photo_url?: string | null; result_image_url?: string | null; medal_type?: "gold" | "silver" | "bronze" | null; category_label?: string | null;
};
type Announcement = {
  id: string; title: string; summary: string; category: "news" | "notice" | "general";
  starts_at: string | null; published_at: string | null; body?: string | null; image_url?: string | null;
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
type SportOption = { id: string; code: string; name_fa: string; name_en: string };

type PublicFeedPayload = { items?: FeedItem[]; announcements?: Announcement[]; directory?: DirectoryEntry[]; honors?: Honor[] };
let publicFeedCache: { expiresAt: number; payload: PublicFeedPayload } | null = null;
let publicFeedInFlight: Promise<PublicFeedPayload> | null = null;

function loadPublicFeed(): Promise<PublicFeedPayload> {
  if (publicFeedCache && publicFeedCache.expiresAt > Date.now()) return Promise.resolve(publicFeedCache.payload);
  if (publicFeedInFlight) return publicFeedInFlight;
  publicFeedInFlight = fetch("/api/public/sports-feed", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) throw new Error("feed unavailable");
      return await response.json() as PublicFeedPayload;
    })
    .then((payload) => {
      publicFeedCache = { payload, expiresAt: Date.now() + 30_000 };
      return payload;
    })
    .finally(() => { publicFeedInFlight = null; });
  return publicFeedInFlight;
}

const honorLabels: Record<Honor["honor_type"], string> = {
  championship: "قهرمانی", cup: "جام و کاپ", medal: "مدال", title: "عنوان", achievement: "دستاورد",
};
const levelLabels: Record<string, string> = {
  local: "شهرستانی", provincial: "استانی", national: "کشوری", international: "بین‌المللی",
};

export default function PublicSportsFeed({ section = "all" }: { section?: "all" | "news" | "calendar" | "results" | "directory" | "honors" | "disciplines" }) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [honors, setHonors] = useState<Honor[]>([]);
  const [sports, setSports] = useState<SportOption[]>([]);
  const [catalogueUnavailable, setCatalogueUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    if (section === "disciplines") {
      fetch("/api/public/sports-catalogue", { cache: "no-store" })
        .then(async (response) => {
          const payload = await response.json() as { catalogue?: SportOption[] };
          if (!response.ok) throw new Error("catalogue unavailable");
          if (active) setSports(payload.catalogue ?? []);
        })
        .catch(() => { if (active) setCatalogueUnavailable(true); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }
    loadPublicFeed()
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

  if (section === "disciplines") return (
    <div className="public-discipline-grid">
      {catalogueUnavailable ? <div className="public-empty-state"><strong>فهرست رشته‌ها فعلاً در دسترس نیست.</strong><small>پس از برقراری سرویس کاتالوگ، رشته‌های تأییدشده نمایش داده می‌شوند.</small></div> : sports.length === 0 ? <div className="public-empty-state"><strong>هنوز رشتهٔ تأییدشده‌ای برای نمایش عمومی ثبت نشده است.</strong><small>با ثبت و انتشار رشته‌ها در کاتالوگ رسمی هیئت، این بخش خودکار به‌روزرسانی می‌شود.</small></div> : sports.map((sport) => (
        <article className="public-discipline-card" key={sport.id}><span className="public-eyebrow">OFFICIAL DISCIPLINE</span><strong>{sport.name_fa}</strong><small>{sport.name_en}</small></article>
      ))}
    </div>
  );

  const events = items.filter((item) => item.item_type === "event");
  const results = items.filter((item) => item.item_type === "result");
  const podiumGroups = Object.values(results.reduce<Record<string, FeedItem[]>>((groups, item) => {
    const key = `${item.event_id || item.title + item.event_date}::${item.category_label || "unspecified"}`;
    (groups[key] ??= []).push(item);
    return groups;
  }, {}));

  if (section === "honors") return (
    <div className="public-honors-grid">
      {honors.length === 0 ? <div className="public-empty-state"><strong>هنوز افتخار تأییدشده‌ای برای نمایش ثبت نشده است.</strong><small>پس از ثبت و تأیید جام‌ها، کاپ‌ها، مدال‌ها و عناوین قهرمانی، ویترین به‌صورت خودکار به‌روزرسانی می‌شود.</small></div> : honors.map((honor) => (
        <article className="public-honor-card" key={honor.id}>
          {honor.image_url ? <Image className="public-honor-image" src={honor.image_url} alt={honor.title} width={640} height={420} unoptimized loading="lazy" /> : <div className="public-honor-placeholder" aria-hidden="true"><span>🏆</span><small>ILAM SPORTS HONORS</small></div>}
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
        <article className="public-feed-card public-announcement-card" key={item.id}>
          {item.image_url ? <Image className="public-announcement-image" src={item.image_url} alt={"تصویر خبر: " + item.title} width={1200} height={675} unoptimized loading="lazy" /> : <div className="public-announcement-image-placeholder" role="img" aria-label={"تصویر خبر: " + item.title}><span>ILAM NEWS</span><strong>تصویر در انتظار بارگذاری</strong></div>}
          <span className="public-eyebrow">{item.category === "news" ? "خبر رسمی" : item.category === "notice" ? "اطلاعیه رسمی" : "اطلاع‌رسانی"}</span>
          <strong>{item.title}</strong>
          <p className="public-announcement-summary">{item.summary}</p>
          {item.body && <div className="public-announcement-body">{item.body.split(/\r?\n/).map((paragraph, index) => paragraph.trim() ? <p key={index}>{paragraph}</p> : null)}</div>}
          <small>{item.published_at ? "تاریخ انتشار: " + new Date(item.published_at).toLocaleString("fa-IR") : ""}{item.starts_at ? " · زمان اجرا/نمایش: " + new Date(item.starts_at).toLocaleString("fa-IR") : ""}</small>
        </article>
      ))}
    </div>
  );

  if (section === "calendar") return (
    <div className="public-feed-list">
      {events.length === 0 ? <p className="public-feed-muted">در حال حاضر رویداد یا مسابقه منتشرشده‌ای در تقویم وجود ندارد.</p> : (
        <div className="public-table-wrap"><table className="public-data-table">
          <thead><tr><th>رویداد / مسابقه</th><th>رشته</th><th>تاریخ</th><th>محل برگزاری</th></tr></thead>
          <tbody>{events.map((item) => <tr key={item.item_id}><td>{item.title}</td><td>{item.sport_type || "—"}</td><td>{new Date(item.event_date).toLocaleDateString("fa-IR")}</td><td>{item.location || "اعلام نشده"}</td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );

  if (section === "results") return (
    <div className="public-feed-list">
      {results.length === 0 ? <p className="public-feed-muted">هنوز نتیجه‌ای برای انتشار عمومی تأیید نشده است.</p> : (
        <div className="public-podium-groups">
          {podiumGroups.map((group) => {
            const podium = group.filter((item) => item.rank === 1 || item.rank === 2 || item.rank === 3)
              .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
            const otherResults = group.filter((item) => ![1, 2, 3].includes(item.rank ?? 0));
            return <section className="public-feed-group" key={group[0].event_id || group[0].item_id}>
              <h3>{group[0].title}</h3>
              <p className="public-feed-muted">{group[0].sport_type || "رشته ورزشی"} · {new Date(group[0].event_date).toLocaleDateString("fa-IR")} · {group[0].category_label || "رده: اعلام‌نشده"}</p>
              {podium.length > 0 ? <div className="public-podium-grid">
                {podium.map((item) => {
                  const medal = item.rank === 1 ? "🥇 مدال طلا" : item.rank === 2 ? "🥈 مدال نقره" : "🥉 مدال برنز";
                  return <article className="public-feed-card public-podium-card" key={item.item_id}>
                    <strong>{medal}</strong>
                    {item.photo_url ? <Image className="public-honor-image" src={item.photo_url} alt={item.result_image_url ? "تصویر مرتبط با نتیجه مسابقه" : item.member_name || "تصویر ورزشکار"} width={180} height={180} unoptimized loading="lazy" /> : <div className="public-honor-placeholder" aria-hidden="true"><span>🏅</span><small>تصویر منتشرنشده</small></div>}
                    <h4>{item.member_name || "نام ورزشکار با رضایت معتبر نمایش داده می‌شود"}</h4>
                    <p>امتیاز: {item.score ?? "—"}</p>
                  </article>;
                })}
              </div> : <p className="public-feed-muted">برای این مسابقه سکوی مدالی منتشر نشده است.</p>}
              {otherResults.length > 0 && <div className="public-table-wrap"><table className="public-data-table">
                <thead><tr><th>ورزشکار</th><th>امتیاز</th><th>رتبه</th></tr></thead>
                <tbody>{otherResults.map((item) => <tr key={item.item_id}><td>{item.member_name || "نام عمومی ثبت نشده"}</td><td>{item.score ?? "—"}</td><td>{item.rank ?? "—"}</td></tr>)}</tbody>
              </table></div>}
            </section>;
          })}
        </div>
      )}
      <small className="public-data-note">فقط نتایج تأییدشده و رسماً منتشرشده نمایش داده می‌شوند. نام و تصویر ورزشکار صرفاً با رضایت تأییدشده و در صورت لزوم رضایت سرپرست نمایش داده می‌شود.</small>
    </div>
  );

  if (section === "directory") return (
    <div className="public-feed-list">
      {directory.length === 0 ? <p className="public-feed-muted">هنوز باشگاه یا مرکز ورزشی برای نمایش عمومی منتشر نشده است.</p> : directory.map((entry) => (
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
    <section className="public-feed-group"><h3>اخبار و اطلاعیه‌ها</h3>{announcements.slice(0, 3).map((item) => <article className="public-feed-card public-announcement-card" key={item.id}>
      {item.image_url ? <Image className="public-announcement-image" src={item.image_url} alt={"تصویر خبر: " + item.title} width={1200} height={675} unoptimized loading="lazy" /> : <div className="public-announcement-image-placeholder" role="img" aria-label={"تصویر خبر: " + item.title}><span>ILAM NEWS</span><strong>تصویر در انتظار بارگذاری</strong></div>}
      <span className="public-eyebrow">{item.category === "news" ? "خبر رسمی" : item.category === "notice" ? "اطلاعیه رسمی" : "اطلاع‌رسانی"}</span>
      <strong>{item.title}</strong><p className="public-announcement-summary">{item.summary}</p>
      {item.body && <div className="public-announcement-body">{item.body.split(/\r?\n/).map((paragraph, index) => paragraph.trim() ? <p key={index}>{paragraph}</p> : null)}</div>}
      <small>{item.published_at ? "تاریخ انتشار: " + new Date(item.published_at).toLocaleDateString("fa-IR") : ""}</small>
    </article>)}</section>
    <section className="public-feed-group"><h3>رویدادهای پیش‌رو و منتشرشده</h3>{events.slice(0, 3).map((item) => <article className="public-feed-card" key={item.item_id}><strong>{item.title}</strong><p>{item.sport_type || "رشته ورزشی"} · {new Date(item.event_date).toLocaleDateString("fa-IR")} · {item.location || "محل اعلام نشده"}</p></article>)}</section>
  </div>;
}
