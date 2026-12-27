"use client";

import { useEffect, useMemo, useState } from "react";

type PublicMember = { display_name: string; sport_type: string | null };

export default function PublicAthleteDirectory() {
  const [members, setMembers] = useState<PublicMember[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public/sports-members", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("directory unavailable");
        return response.json() as Promise<{ members?: PublicMember[] }>;
      })
      .then((payload) => { if (active) setMembers(payload.members ?? []); })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("fa");
    if (!normalized) return members;
    return members.filter((member) =>
      [member.display_name, member.sport_type ?? ""]
        .some((value) => value.toLocaleLowerCase("fa").includes(normalized)),
    );
  }, [members, query]);

  return (
    <section className="public-athlete-directory" aria-labelledby="public-athlete-directory-title">
      <div className="public-athlete-directory-heading">
        <div>
          <span>PUBLIC ATHLETE DIRECTORY</span>
          <h1 id="public-athlete-directory-title">معرفی عمومی ورزشکاران</h1>
          <p>در این فهرست فقط نام ورزشکارانی نمایش داده می‌شود که عضویت و هویت آن‌ها تأیید شده و مجوز معتبر انتشار نام ثبت کرده‌اند.</p>
        </div>
        <strong>{members.length.toLocaleString("fa-IR")} ورزشکار</strong>
      </div>

      <label className="public-athlete-directory-search">
        <span>جست‌وجو در نام یا رشته ورزشی</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="نام یا رشته ورزشی..." />
      </label>

      {loading ? <p className="public-athlete-directory-state">در حال دریافت فهرست مجاز انتشار…</p>
        : unavailable ? <p className="public-athlete-directory-state">در حال حاضر دریافت فهرست عمومی ممکن نیست.</p>
        : filtered.length ? (
          <div className="public-athlete-directory-grid">
            {filtered.map((member, index) => (
              <article className="public-athlete-directory-card" key={member.display_name + "-" + index}>
                <span aria-hidden="true">♙</span>
                <div><strong>{member.display_name}</strong><small>{member.sport_type || "رشته ورزشی"}</small></div>
              </article>
            ))}
          </div>
        ) : <p className="public-athlete-directory-state">{members.length ? "موردی با این عبارت پیدا نشد." : "هنوز ورزشکاری با شرایط انتشار عمومی ثبت نشده است."}</p>}

      <p className="public-athlete-directory-privacy">شماره عضویت، شماره تماس، شهرستان، مدارک هویتی و سایر اطلاعات خصوصی در این صفحه منتشر نمی‌شوند. لغو مجوز انتشار، نمایش نام را متوقف می‌کند.</p>
    </section>
  );
}
