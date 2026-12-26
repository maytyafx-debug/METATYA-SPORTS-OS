"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

type BoardMember = { position_title: string; full_name: string; position_rank: number };
type Honor = {
  id: string;
  honor_type: "championship" | "cup" | "medal" | "title" | "achievement";
  title: string;
  competition_name: string | null;
  sport_type: string | null;
  achievement_year: number;
  achievement_level: string | null;
  description: string | null;
  image_url: string | null;
  recipient_display: string | null;
};

const levelLabels: Record<string, string> = {
  local: "شهرستانی", provincial: "استانی", national: "کشوری", international: "بین‌المللی",
};
const isOlympicHonor = (honor: Honor) =>
  /المپیک|olympic/i.test([honor.title, honor.competition_name, honor.description].filter(Boolean).join(" "));

export function ShootingTopicRotation() {
  const topics = [
    "تاریخچه و افتخارات تیراندازی استان ایلام",
    "معرفی مسابقات رسمی و فرصت‌های مشارکت",
    "آموزش پایه و توسعه مسیر ورزشی نوجوانان",
    "آمادگی جسمانی و تندرستی ورزشکاران",
    "تمرکز ذهنی و مدیریت فشار رقابت",
    "اخلاق ورزشی، احترام و روحیه تیمی",
    "نقش مربیان و داوران در رشد ورزش",
    "حمایت خانواده از مسیر ورزشی فرزندان",
    "ایمنی و نظم در محیط‌های ورزشی",
  ];
  const [active, setActive] = useState(0);
  useEffect(() => {
    const interval = window.setInterval(() => setActive((current) => (current + 1) % topics.length), 6500);
    return () => window.clearInterval(interval);
  }, [topics.length]);
  return (
    <span className="federation-topic-rotation" aria-live="polite">
      <small>موضوع روز ورزش تیراندازی</small>
      <strong key={active}>{topics[active]}</strong>
    </span>
  );
}

export default function PublicFederationShowcase({ boardMembers }: { boardMembers: BoardMember[] }) {
  const [honors, setHonors] = useState<Honor[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-feed", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("public feed unavailable");
        return response.json() as Promise<{ honors?: Honor[] }>;
      })
      .then((payload) => { if (active) setHonors(payload.honors ?? []); })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const olympicHonors = honors.filter(isOlympicHonor);
  const cupHonors = honors.filter((honor) => !isOlympicHonor(honor) && ["cup", "championship"].includes(honor.honor_type));
  const medalHonors = honors.filter((honor) => !isOlympicHonor(honor) && honor.honor_type === "medal");
  const featuredGallery = [
    cupHonors.find((honor) => honor.image_url),
    medalHonors.find((honor) => honor.image_url),
    olympicHonors.find((honor) => honor.image_url),
    ...honors.filter((honor) => honor.image_url),
  ]
    .filter((honor): honor is Honor => Boolean(honor))
    .filter((honor, index, list) => list.findIndex((item) => item.id === honor.id) === index)
    .slice(0, 3);

  function renderHonor(honor: Honor, icon: string, label: string) {
    return (
      <article className="federation-honor-card" key={honor.id}>
        <span className="federation-honor-mark" aria-hidden="true">{icon}</span>
        <div className="federation-honor-copy">
          <span className="federation-honor-type">{label}</span>
          <h4>{honor.title}</h4>
          {honor.competition_name && <p>{honor.competition_name}</p>}
          <div className="federation-honor-meta">
            <span>{honor.sport_type || "تیراندازی"}</span>
            <span>{honor.achievement_year.toLocaleString("fa-IR")}</span>
            {honor.achievement_level && <span>{levelLabels[honor.achievement_level] || honor.achievement_level}</span>}
          </div>
          {honor.recipient_display && <strong className="federation-honor-recipient">{honor.recipient_display}</strong>}
          {honor.description && <small className="federation-honor-description">{honor.description}</small>}
        </div>
      </article>
    );
  }

  return (
    <>
      <section className="shooting-lower-section federation-about" id="about">
        <span className="shooting-kicker">ABOUT THE FEDERATION</span>
        <h2>معرفی هیئت تیراندازی استان ایلام</h2>
        <p>این بخش از سوابق ثبت‌شده هیئت‌رئیسه در سامانه مدیریت خوانده می‌شود؛ سمت‌ها و اعضای فعالِ مجاز برای انتشار، به‌صورت خودکار نمایش داده می‌شوند.</p>
        {boardMembers.length ? (
          <div className="federation-board-grid">
            {boardMembers.map((member, index) => (
              <article className="federation-board-card" key={member.position_title + "-" + member.full_name + "-" + index}>
                <span>{member.position_title}</span><strong>{member.full_name}</strong>
              </article>
            ))}
          </div>
        ) : <p className="federation-empty-note">اطلاعات عمومی هیئت‌رئیسه در حال حاضر برای نمایش در دسترس نیست.</p>}
      </section>

      <section className="shooting-lower-section federation-honors" id="honors">
        <span className="shooting-kicker">CHAMPIONS & HONORS</span>
        <h2>تالار افتخارات هیئت</h2>
        <p>ویترین افتخارات تأییدشده؛ شامل جام‌های قهرمانی، مدال‌ها و افتخارات المپیکی.</p>
        {loading ? <p className="federation-empty-note">در حال دریافت افتخارات رسمی…</p>
          : unavailable ? <p className="federation-empty-note">دریافت اطلاعات افتخارات فعلاً ممکن نیست.</p>
          : honors.length === 0 ? <p className="federation-empty-note">هنوز افتخار تأییدشده‌ای برای نمایش عمومی ثبت نشده است.</p>
          : (
            <div className="federation-honors-groups">
              {cupHonors.length > 0 && (
                <section className="federation-honor-group">
                  <header><span>🏆</span><div><h3>جام‌ها و کاپ‌های قهرمانی</h3><small>{cupHonors.length.toLocaleString("fa-IR")} افتخار ثبت‌شده</small></div></header>
                  <div className="federation-honor-grid">{cupHonors.map((honor) => renderHonor(honor, "🏆", "جام و قهرمانی"))}</div>
                </section>
              )}
              {medalHonors.length > 0 && (
                <section className="federation-honor-group">
                  <header><span>🥇</span><div><h3>مدال‌های کسب‌شده</h3><small>{medalHonors.length.toLocaleString("fa-IR")} افتخار ثبت‌شده</small></div></header>
                  <div className="federation-honor-grid">{medalHonors.map((honor) => renderHonor(honor, "🏅", "مدال ورزشی"))}</div>
                </section>
              )}
              {olympicHonors.length > 0 && (
                <section className="federation-honor-group">
                  <header><span>🌟</span><div><h3>قهرمانان و افتخارات المپیکی</h3><small>{olympicHonors.length.toLocaleString("fa-IR")} افتخار ثبت‌شده</small></div></header>
                  <div className="federation-honor-grid">{olympicHonors.map((honor) => renderHonor(honor, "🌟", "افتخار المپیکی"))}</div>
                </section>
              )}
            </div>
          )}
      </section>

      <section className="shooting-lower-section federation-gallery" id="gallery">
        <span className="shooting-kicker">FEDERATION PHOTO GALLERY</span>
        <h2>گالری تصاویر هیئت</h2>
        <p>سه تصویر منتخب از افتخارات رسمی و مجاز برای انتشار عمومی.</p>
        {loading ? <p className="federation-empty-note">در حال دریافت تصاویر منتخب…</p>
          : unavailable || featuredGallery.length === 0 ? <p className="federation-empty-note">تصویر عمومی تأییدشده‌ای برای نمایش در گالری در دسترس نیست.</p>
          : (
            <div className="federation-gallery-grid">
              {featuredGallery.map((honor) => (
                <article className="federation-gallery-card" key={honor.id}>
                  <div className="federation-gallery-image">
                    <Image src={honor.image_url!} alt={honor.title} width={900} height={620} unoptimized loading="lazy" />
                  </div>
                  <div>
                    <strong>{honor.title}</strong>
                    <small>{honor.competition_name || honor.sport_type || "افتخار رسمی هیئت"}</small>
                    <span>{honor.achievement_year.toLocaleString("fa-IR")}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
      </section>
    </>
  );
}
