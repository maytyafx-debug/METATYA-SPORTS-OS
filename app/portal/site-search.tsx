"use client";

import { useMemo, useState } from "react";

const entries = [
  { title: "صفحه اصلی", detail: "معرفی درگاه هیئت", href: "#home", terms: "خانه اصلی هیئت" },
  { title: "معرفی هیئت", detail: "درباره هیئت تیراندازی ایلام", href: "#about", terms: "معرفی درباره هیئت" },
  { title: "آموزش و توسعه", detail: "برنامه‌های آموزشی و استعدادیابی", href: "#education", terms: "آموزش استعداد یابی توسعه" },
  { title: "اخبار و اطلاعیه‌ها", detail: "خبرهای رسمی هیئت", href: "#news", terms: "خبر اطلاعیه" },
  { title: "مسابقات و تقویم", detail: "رویدادها و برنامه رقابت‌ها", href: "#calendar", terms: "مسابقه رویداد تقویم" },
  { title: "ثبت‌نام مسابقات", detail: "درخواست شرکت در رویداد منتشرشده", href: "/portal/competitions", terms: "ثبت نام رقابت شرکت" },
  { title: "ثبت درخواست عضویت", detail: "ارسال درخواست اولیه عضویت", href: "#registration", terms: "عضویت ورزشکار ثبت نام اولیه" },
  { title: "ورزشکاران", detail: "ورود و پیگیری پرونده شخصی", href: "/portal/login", terms: "ورزشکار پرونده" },
  { title: "مربیان", detail: "ورود به فضای کاری تیم و تمرین", href: "/login?next=%2Fcoach-workspace", terms: "مربی مربیان تیم تمرین" },
  { title: "داوران", detail: "اطلاعات تماس و پیگیری از هیئت", href: "#contact", terms: "داور داوری داوران" },
  { title: "نتایج مسابقات", detail: "نتایج رسمی و تأییدشده", href: "#results", terms: "نتیجه مقام مدال" },
  { title: "تالار افتخارات", detail: "قهرمانان و افتخارات منتشرشده", href: "#honors", terms: "افتخار قهرمان" },
  { title: "گالری تصاویر", detail: "تصاویر رسمی مسابقات و برنامه‌ها", href: "#gallery", terms: "عکس تصویر گالری" },
  { title: "ارتباط با هیئت", detail: "راه‌های ارتباطی رسمی", href: "#contact", terms: "تماس ارتباط تلفن" },
];

export default function SiteSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("fa");
    if (!normalized) return entries.slice(0, 5);
    return entries.filter((entry) =>
      (entry.title + " " + entry.detail + " " + entry.terms).toLocaleLowerCase("fa").includes(normalized),
    ).slice(0, 7);
  }, [query]);

  return (
    <div className="shooting-search-wrap">
      <button
        type="button"
        className="shooting-search shooting-search-trigger"
        aria-expanded={open}
        aria-controls="shooting-site-search-panel"
        onClick={() => { setOpen((value) => !value); setQuery(""); }}
      >
        <span aria-hidden="true">⌕</span><span>جستجو در بخش‌ها</span>
      </button>
      {open && (
        <div className="shooting-search-panel" id="shooting-site-search-panel">
          <label htmlFor="shooting-site-search-input">نام بخش یا خدمت را بنویسید</label>
          <input
            id="shooting-site-search-input"
            type="search"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="مثلاً مسابقات، مربیان، نتایج…"
          />
          <div className="shooting-search-results" aria-live="polite">
            {results.length ? results.map((entry) => (
              <a key={entry.title} href={entry.href} onClick={() => setOpen(false)}>
                <strong>{entry.title}</strong><small>{entry.detail}</small>
              </a>
            )) : <p>نتیجه‌ای پیدا نشد. عبارت دیگری را امتحان کنید.</p>}
          </div>
          <button type="button" className="shooting-search-close" onClick={() => setOpen(false)}>بستن جستجو</button>
        </div>
      )}
    </div>
  );
}
