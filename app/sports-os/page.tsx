import Link from "next/link";

export const metadata = {
  title: "METATYA SPORTS OS | معرفی سامانه",
  description: "METATYA SPORTS OS؛ زیرساخت مشترک مدیریت سازمان‌ها و رشته‌های ورزشی.",
};

// فقط مسیرهای عمومی و ورود در این صفحه لینک می‌شوند.
// لینک‌های مدیریتی، مالی و داخلی عمداً حذف شده‌اند.
const sportDomains = [
  { title: "تیراندازی ایلام", detail: "درگاه عمومی و خدمات ورزشی استان ایلام", href: "/portal", status: "فعال" },
  { title: "فوتبال", detail: "زیرسیستم تخصصی فوتبال", href: null, status: "در حال توسعه" },
  { title: "والیبال", detail: "زیرسیستم تخصصی والیبال", href: null, status: "در حال توسعه" },
  { title: "سایر رشته‌ها", detail: "افزودن رشته‌های جدید بر بستر هسته مشترک", href: null, status: "قابل توسعه" },
];

// قابلیت‌های نقشه‌راه: فقط نام و وضعیت. هیچ‌کدام عملیاتی اعلام نمی‌شوند.
const roadmap = [
  "هسته مشترک: سازمان‌ها، کاربران، نقش‌ها و دسترسی‌ها",
  "ماژول‌های مدیریتی: اعضا، مربیان، داوران، مسابقات، نتایج و اخبار",
  "پرتال ورزشکار و میز کار مربی و داور",
  "بازار استعداد ورزشی",
  "گزارش‌گیری و تحلیل",
];

export default function SportsOSHomePage() {
  return (
    <main className="sports-os-home" dir="rtl">
      <style>{`
        .sports-os-home{--bg:#080d10;--panel:#10191e;--panel2:#142128;--line:#26353b;--green:#00ff9d;--muted:#9eafb3;--silver:#d6e0df;min-height:100vh;background:radial-gradient(ellipse at 80% -10%,rgba(0,255,157,.13),transparent 38%),var(--bg);color:#f2f7f5;font-family:inherit}
        .sports-os-home *{box-sizing:border-box}.so-wrap{width:min(1180px,calc(100% - 36px));margin:auto}
        .so-top{display:flex;justify-content:space-between;align-items:center;padding:22px 0;border-bottom:1px solid var(--line);gap:16px}
        .so-brand{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}.so-mark{width:46px;height:46px;display:grid;place-items:center;border:1px solid var(--green);border-radius:14px;color:var(--green);font-size:25px;font-weight:900}.so-brand strong{display:block;letter-spacing:2px;font-size:19px}.so-brand small{display:block;color:var(--muted);font-size:10px;letter-spacing:2px;margin-top:3px}
        .so-nav{display:flex;gap:10px;flex-wrap:wrap}.so-nav a,.so-btn{color:var(--silver);text-decoration:none;border:1px solid var(--line);padding:10px 14px;border-radius:10px;font-size:13px}.so-nav a:hover,.so-btn:hover{border-color:var(--green);color:var(--green)}
        .so-hero{padding:64px 0 44px;max-width:760px}.so-kicker{color:var(--green);font-size:11px;letter-spacing:2px;font-weight:800}.so-hero h1{font-size:clamp(32px,5vw,54px);line-height:1.25;margin:14px 0;color:#f6fbf9}.so-hero h1 span{color:var(--green)}.so-hero p{color:var(--muted);font-size:16px;line-height:2}
        .so-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.so-btn.primary{background:var(--green);border-color:var(--green);color:#06110c;font-weight:800}
        .so-section{padding:30px 0 20px}.so-heading{margin-bottom:18px}.so-heading h2{font-size:22px;margin:7px 0}.so-heading p{margin:0;color:var(--muted);font-size:13px;line-height:1.9}
        .so-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
        .so-card{display:block;background:linear-gradient(145deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:15px;padding:18px;color:inherit;text-decoration:none;min-height:110px}a.so-card:hover{border-color:#00ff9d90}
        .so-card h3{font-size:16px;margin:8px 0 6px}.so-card p{color:var(--muted);font-size:12px;line-height:1.8;margin:0}.so-status{display:inline-block;font-size:11px;color:#e4b96b;border:1px solid #66512b;border-radius:999px;padding:3px 10px}.so-status.ok{color:var(--green);border-color:#1e5b46}
        .so-list{list-style:none;padding:0;margin:0;display:grid;gap:10px}.so-list li{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px;color:var(--silver);font-size:14px;line-height:1.8}
        .so-note{border:1px solid #66512b;background:#211b10;color:#e7d5ae;border-radius:13px;padding:14px 16px;font-size:12px;line-height:1.9;margin:25px 0}
        .so-footer{border-top:1px solid var(--line);margin-top:42px;padding:24px 0;color:var(--muted);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px}
        @media(max-width:800px){.so-grid{grid-template-columns:1fr}.so-top{align-items:flex-start;flex-direction:column}}
      `}</style>

      <div className="so-wrap">
        <header className="so-top">
          <Link href="/sports-os" className="so-brand" aria-label="صفحه اصلی METATYA SPORTS OS">
            <span className="so-mark">M</span>
            <span><strong>METATYA</strong><small>SPORTS OPERATING SYSTEM</small></span>
          </Link>
          <nav className="so-nav" aria-label="دسترسی سریع">
            <Link href="/portal">درگاه عمومی</Link>
            <Link href="/login">ورود به سامانه</Link>
          </nav>
        </header>

        <section className="so-hero">
          <span className="so-kicker">SHARED CORE · MULTI-SPORT</span>
          <h1>مدیریت یکپارچه ورزش،<br /><span>در یک هسته مشترک</span></h1>
          <p>METATYA SPORTS OS زیرساخت مشترک مدیریت سازمان‌ها و رشته‌های ورزشی است. هر رشته درگاه عمومی و فضای کاری خود را دارد و از قابلیت‌های مشترک سامانه استفاده می‌کند.</p>
          <div className="so-actions">
            <Link className="so-btn primary" href="/portal">ورود به درگاه عمومی</Link>
            <Link className="so-btn" href="/login">ورود به سامانه</Link>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><span className="so-kicker">رشته‌های ورزشی</span><h2>وضعیت زیرسیستم‌ها</h2></div>
          <div className="so-grid">
            {sportDomains.map((item) => {
              const body = (
                <>
                  <span className={item.status === "فعال" ? "so-status ok" : "so-status"}>{item.status}</span>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </>
              );
              return item.href ? (
                <Link className="so-card" href={item.href} key={item.title}>{body}</Link>
              ) : (
                <article className="so-card" key={item.title}>{body}</article>
              );
            })}
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><span className="so-kicker">نقشه‌راه</span><h2>قابلیت‌هایی که هنوز عملیاتی نیستند</h2><p>این موارد در نقشه‌راه قرار دارند و تا تأیید سرتاسری (ثبت، بازیابی و مجوز) عملیاتی اعلام نمی‌شوند.</p></div>
          <ul className="so-list">
            {roadmap.map((item) => <li key={item}>{item} <span className="so-status">در نقشه‌راه</span></li>)}
          </ul>
        </section>

        <div className="so-note">
          این صفحه معرفی سامانه است. اطلاعات منتشرشده در درگاه عمومی نمایش داده می‌شوند و دسترسی به بخش‌های مدیریتی فقط پس از ورود مجاز امکان‌پذیر است.
        </div>

        <footer className="so-footer">
          <span>METATYA SPORTS OS · CENTRAL PLATFORM</span>
          <span>Shared Core / Multi-Sport / Multi-Tenant</span>
        </footer>
      </div>
    </main>
  );
}
