"use client";

import { useEffect, useState } from "react";

type Sport = {
  id: string;
  code: string;
  name_fa: string;
  name_en: string;
};

export default function PublicSportsCatalogue() {
  const [sports, setSports] = useState<Sport[]>([]);
  const [message, setMessage] = useState("در حال دریافت فهرست رشته‌ها…");

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-catalogue", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { catalogue?: Sport[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "فهرست رشته‌ها در دسترس نیست.");
        if (!active) return;
        setSports(payload.catalogue ?? []);
        setMessage(payload.catalogue?.length ? "" : "هنوز رشته فعالی برای نمایش عمومی ثبت نشده است.");
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : "دریافت فهرست رشته‌ها ناموفق بود.");
      });
    return () => { active = false; };
  }, []);

  if (!sports.length) {
    return <div className="public-empty-state" role="status"><strong>فهرست رشته‌های ورزشی</strong><small>{message}</small></div>;
  }

  return (
    <div className="public-sports-catalogue" aria-label="رشته‌های ورزشی فعال">
      {sports.map((sport) => (
        <article className="public-sport-tile" key={sport.id}>
          <span>{sport.code.toUpperCase()}</span>
          <strong>{sport.name_fa}</strong>
          <small>{sport.name_en}</small>
        </article>
      ))}
    </div>
  );
}
