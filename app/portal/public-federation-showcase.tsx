"use client";

import { useEffect, useMemo, useState } from "react";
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
  local: "شهرستانی",
  provincial: "استانی",
  national: "کشوری",
  international: "بین‌المللی",
};
const isOlympicHonor = (honor: Honor) =>
  /المپیک|olympic/i.test([honor.title, honor.competition_name, honor.description].filter(Boolean).join(" "));

const categoryOptions = [
  { id: "all", label: "همه افتخارات" },
  { id: "cups", label: "جام و قهرمانی" },
  { id: "medals", label: "مدال‌ها" },
  { id: "olympic", label: "المپیکی" },
  { id: "other", label: "سایر عناوین" },
] as const;

export function SportsTopicRotation() {
  const topics = [
    "تاریخچه و افتخارات رشته ورزشی",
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
      <small>موضوعات ورزشی و مسیر توسعه</small>
      <strong key={active}>{topics[active]}</strong>
    </span>
  );
}

export const ShootingTopicRotation = SportsTopicRotation;

export default function PublicFederationShowcase({ boardMembers }: { boardMembers: BoardMember[] }) {
  const [honors, setHonors] = useState<Honor[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<(typeof categoryOptions)[number]["id"]>("all");
  const [selectedYear, setSelectedYear] = useState("all");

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

  const orderedBoardMembers = useMemo(
    () => [...boardMembers].sort((a, b) => a.position_rank - b.position_rank || a.position_title.localeCompare(b.position_title, "fa")),
    [boardMembers],
  );
  const presidentIndex = orderedBoardMembers.findIndex(
    (member) => /رئیس/.test(member.position_title) && !/نایب/.test(member.position_title),
  );
  const years = useMemo(
    () => [...new Set(honors.map((honor) => honor.achievement_year))].sort((a, b) => b - a),
    [honors],
  );
  const filteredHonors = useMemo(() => honors.filter((honor) => {
    if (selectedYear !== "all" && String(honor.achievement_year) !== selectedYear) return false;
    if (selectedCategory === "cups") return !isOlympicHonor(honor) && ["cup", "championship"].includes(honor.honor_type);
    if (selectedCategory === "medals") return !isOlympicHonor(honor) && honor.honor_type === "medal";
    if (selectedCategory === "olympic") return isOlympicHonor(honor);
    if (selectedCategory === "other") return !isOlympicHonor(honor) && !["cup", "championship", "medal"].includes(honor.honor_type);
    return true;
  }), [honors, selectedCategory, selectedYear]);

  const groups = [
    { key: "cups", title: "جام‌ها و قهرمانی‌ها", icon: "🏆", label: "جام و قهرمانی", items: filteredHonors.filter((honor) => !isOlympicHonor(honor) && ["cup", "championship"].includes(honor.honor_type)) },
    { key: "medals", title: "مدال‌های کسب‌شده", icon: "🥇", label: "مدال ورزشی", items: filteredHonors.filter((honor) => !isOlympicHonor(honor) && honor.honor_type === "medal") },
    { key: "olympic", title: "افتخارات المپیکی", icon: "🌟", label: "افتخار المپیکی", items: filteredHonors.filter(isOlympicHonor) },
    { key: "other", title: "عناوین و دستاوردها", icon: "🏅", label: "عنوان و دستاورد", items: filteredHonors.filter((honor) => !isOlympicHonor(honor) && !["cup", "championship", "medal"].includes(honor.honor_type)) },
  ];

  function renderHonor(honor: Honor, label: string) {
    return (
      <article className="federation-honor-card" key={honor.id}>
        {honor.image_url
          ? <div className="federation-honor-media"><Image src={honor.image_url} alt={`تصویر افتخار: ${honor.title}`} width={180} height={140} unoptimized loading="lazy" /></div>
          : <span className="federation-honor-mark" aria-hidden="true">🏆</span>}
        <div className="federation-honor-copy">
          <span className="federation-honor-type">{label}</span>
          <h4>{honor.title}</h4>
          {honor.competition_name && <p>{honor.competition_name}</p>}
          <div className="federation-honor-meta">
            <span>{honor.sport_type || "رشته ورزشی"}</span>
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
        <div className="federation-section-heading">
          <div>
            <h2>معرفی هیئت</h2>
            <p>ساختار مدیریتی رسمی بر اساس سوابق جاری سازمان؛ فقط سمت‌های فعال و افرادی که مجوز معتبر نمایش نام دارند، در این بخش دیده می‌شوند.</p>
          </div>
          <span className="federation-section-count">{orderedBoardMembers.length.toLocaleString("fa-IR")} سمت قابل نمایش</span>
        </div>
        {orderedBoardMembers.length ? (
          <div className="federation-board-grid">
            {orderedBoardMembers.map((member, index) => {
              const isPresident = index === presidentIndex;
              return (
                <article className={`federation-board-card${isPresident ? " federation-board-card-lead" : ""}`} key={member.position_title + "-" + member.full_name}>
                  <span className="federation-board-role">{member.position_title}</span>
                  <strong>{member.full_name}</strong>
                  <small>{isPresident ? "مسئولیت ارشد هیئت" : "عضو ساختار مدیریتی"}</small>
                </article>
              );
            })}
          </div>
        ) : <p className="federation-empty-note">در حال حاضر سمت فعالِ دارای مجوز انتشار نام برای نمایش عمومی ثبت نشده است.</p>}
      </section>

      <section className="shooting-lower-section federation-honors" id="honors">
        <span className="shooting-kicker">CHAMPIONS & HONORS</span>
        <div className="federation-section-heading">
          <div>
            <h2>تالار افتخارات</h2>
            <p>آرشیو تصویری افتخارات تأییدشده؛ نام و تصویر اشخاص فقط در محدوده مجوز معتبر همان پرونده نمایش داده می‌شود.</p>
          </div>
          <span className="federation-section-count">{honors.length.toLocaleString("fa-IR")} افتخار ثبت‌شده</span>
        </div>
        {loading ? <p className="federation-empty-note">در حال دریافت افتخارات رسمی…</p>
          : unavailable ? <p className="federation-empty-note">دریافت اطلاعات افتخارات فعلاً ممکن نیست.</p>
          : honors.length === 0 ? <p className="federation-empty-note">هنوز افتخار تأییدشده‌ای برای نمایش عمومی ثبت نشده است.</p>
          : (
            <>
              <div className="federation-honors-toolbar">
                <div className="federation-honors-filters" role="group" aria-label="فیلتر نوع افتخار">
                  {categoryOptions.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={selectedCategory === option.id ? "is-selected" : ""}
                      aria-pressed={selectedCategory === option.id}
                      onClick={() => setSelectedCategory(option.id)}
                    >{option.label}</button>
                  ))}
                </div>
                <label className="federation-year-filter">
                  <span>سال کسب افتخار</span>
                  <select value={selectedYear} onChange={(event) => setSelectedYear(event.target.value)}>
                    <option value="all">همه سال‌ها</option>
                    {years.map((year) => <option key={year} value={String(year)}>{year.toLocaleString("fa-IR")}</option>)}
                  </select>
                </label>
              </div>
              {filteredHonors.length === 0
                ? <p className="federation-empty-note">برای فیلتر انتخاب‌شده افتخاری ثبت نشده است.</p>
                : <div className="federation-honors-groups">
                  {groups.filter((group) => group.items.length > 0).map((group) => (
                    <section className="federation-honor-group" key={group.key}>
                      <header><span>{group.icon}</span><div><h3>{group.title}</h3><small>{group.items.length.toLocaleString("fa-IR")} افتخار</small></div></header>
                      <div className="federation-honor-grid">{group.items.map((honor) => renderHonor(honor, group.label))}</div>
                    </section>
                  ))}
                </div>}
            </>
          )}
      </section>
    </>
  );
}
