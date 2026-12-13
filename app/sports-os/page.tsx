import Link from "next/link";
import { coreModules } from "@/lib/sports-os/core-registry";

export const metadata = {
  title: "METATYA SPORTS OS | مرکز یکپارچه مدیریت ورزش",
  description: "درگاه مادر متاتیا اسپرت او اس؛ هسته مشترک، مدیریت سازمان‌ها و زیرسیستم‌های تخصصی ورزشی.",
};

const entryPoints = [
  { title: "درگاه عمومی ورزش", detail: "اخبار، رویدادها، خدمات و اطلاعات عمومی", href: "/portal", mark: "01" },
  { title: "کنسول هسته مرکزی", detail: "ساختار سازمانی و مدیریت قابلیت‌های مشترک", href: "/core", mark: "02" },
  { title: "پنل مدیریت", detail: "ورود مدیران و دسترسی به عملیات مدیریتی", href: "/login?next=%2Fadmin", mark: "03" },
  { title: "پرتال ورزشکار", detail: "خدمات و پرونده شخصی ورزشکار", href: "/portal/athlete", mark: "04" },
  { title: "بازار استعداد ورزشی", detail: "درگاه مستقل ورزشکاران و حامیان؛ مسیر محصول هنوز ایجاد نشده", href: "/talent-development", mark: "05" },
  { title: "گزارش‌ها و تحلیل", detail: "مرکز گزارش‌گیری سامانه", href: "/reports", mark: "06" },
  { title: "مدیریت درگاه‌ها", detail: "مدیریت سایت‌ها و سازمان‌های زیرمجموعه", href: "/global-sites", mark: "07" },
];

const moduleRoutes: Record<string, string> = {
  "public-portal": "/portal",
  "user-services": "/portal/athlete",
  "sports-directory": "/directory",
  "organization": "/global-sites",
  "analytics": "/reports",
  "workflow": "/inquiries",
  "configuration": "/core",
  "identity-access": "/login?next=%2Fadmin",
};

const moduleStatus = "وضعیت عملیاتی: تأییدنشده";

const operationalAreas = [
  { title: "ورزشکاران و اعضا", href: "/portal/athlete" },
  { title: "مربیان", href: "/admin/coaches" },
  { title: "داوران", href: "/admin/referees" },
  { title: "باشگاه‌ها و مراکز", href: "/directory" },
  { title: "مسابقات و رویدادها", href: "/portal#calendar" },
  { title: "اخبار و اطلاعیه‌ها", href: "/announcements" },
  { title: "نتایج و افتخارات", href: "/hall-of-fame" },
  { title: "اماکن و رزرو", href: "/facilities" },
  { title: "استعدادیابی", href: "/talent-development" },
  { title: "مکاتبات و درخواست‌ها", href: "/inquiries" },
  { title: "انتشار محتوا", href: "/publication" },
  { title: "امور مالی و دارایی‌ها", href: "/admin" },
];

export default function SportsOSHomePage() {
  return (
    <main className="sports-os-home" dir="rtl">
      <style>{`
        .sports-os-home{--bg:#080d10;--panel:#10191e;--panel2:#142128;--line:#26353b;--green:#00ff9d;--muted:#9eafb3;--silver:#d6e0df;min-height:100vh;background:radial-gradient(ellipse at 80% -10%,rgba(0,255,157,.13),transparent 38%),var(--bg);color:#f2f7f5;font-family:inherit}
        .sports-os-home *{box-sizing:border-box}.so-wrap{width:min(1180px,calc(100% - 36px));margin:auto}
        .so-top{display:flex;justify-content:space-between;align-items:center;padding:22px 0;border-bottom:1px solid var(--line);gap:16px}
        .so-brand{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}.so-mark{width:46px;height:46px;display:grid;place-items:center;border:1px solid var(--green);border-radius:14px;color:var(--green);font-size:25px;font-weight:900;box-shadow:0 0 24px #00ff9d20}.so-brand strong{display:block;letter-spacing:2px;font-size:19px}.so-brand small{display:block;color:var(--muted);font-size:10px;letter-spacing:2px;margin-top:3px}
        .so-nav{display:flex;gap:10px;flex-wrap:wrap}.so-nav a,.so-btn{color:var(--silver);text-decoration:none;border:1px solid var(--line);padding:10px 14px;border-radius:10px;font-size:13px}.so-nav a:hover,.so-btn:hover{border-color:var(--green);color:var(--green)}
        .so-hero{padding:64px 0 44px;display:grid;grid-template-columns:1.25fr .75fr;gap:30px;align-items:center}.so-kicker{color:var(--green);font-size:11px;letter-spacing:2px;font-weight:800}.so-hero h1{font-size:clamp(32px,5vw,58px);line-height:1.25;margin:14px 0;color:#f6fbf9}.so-hero h1 span{color:var(--green)}.so-hero p{max-width:680px;color:var(--muted);font-size:16px;line-height:2}
        .so-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.so-btn.primary{background:var(--green);border-color:var(--green);color:#06110c;font-weight:800}.so-hero-card{border:1px solid #1e5b46;background:linear-gradient(145deg,#10251e,#10191e 68%);padding:26px;border-radius:22px;min-height:235px;display:flex;flex-direction:column;justify-content:space-between}.so-orbit{width:120px;height:120px;border:1px solid #00ff9d70;border-radius:50%;display:grid;place-items:center;margin:10px auto;color:var(--green);font-weight:900;box-shadow:0 0 40px #00ff9d12}.so-orbit span{font-size:28px}.so-hero-card small{color:var(--muted);text-align:center;letter-spacing:2px}
        .so-section{padding:30px 0 20px}.so-heading{display:flex;justify-content:space-between;align-items:end;gap:18px;margin-bottom:18px}.so-heading h2{font-size:23px;margin:7px 0}.so-heading p{margin:0;color:var(--muted);font-size:13px;line-height:1.9}.so-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px}
        .so-card{display:block;background:linear-gradient(145deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:15px;padding:18px;color:inherit;text-decoration:none;min-height:118px;transition:.18s}.so-card:hover{border-color:#00ff9d90;transform:translateY(-2px)}.so-card-top{display:flex;justify-content:space-between;align-items:center;gap:8px}.so-number{color:var(--green);font-size:11px;font-weight:900}.so-card h3{font-size:16px;margin:13px 0 6px}.so-card p{color:var(--muted);font-size:12px;line-height:1.8;margin:0}.so-card em{display:block;color:#e4b96b;font-style:normal;font-size:10px;margin-top:12px}
        .so-sports{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.so-sport{border:1px solid var(--line);border-radius:18px;padding:22px;background:linear-gradient(150deg,#17252a,#0e171b);text-decoration:none;color:inherit;min-height:180px;display:flex;flex-direction:column;justify-content:space-between}.so-sport:hover{border-color:var(--green)}.so-sport b{font-size:23px}.so-sport small{color:var(--muted);line-height:1.8}.so-sport span{color:var(--green);font-size:11px;font-weight:800}
        .so-pills{display:flex;gap:8px;flex-wrap:wrap}.so-pill{border:1px solid var(--line);background:#0e171b;border-radius:999px;padding:9px 13px;color:var(--silver);font-size:12px}
        .so-note{border:1px solid #66512b;background:#211b10;color:#e7d5ae;border-radius:13px;padding:14px 16px;font-size:12px;line-height:1.9;margin:25px 0}
        .so-footer{border-top:1px solid var(--line);margin-top:42px;padding:24px 0;color:var(--muted);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px}
        @media(max-width:800px){.so-hero{grid-template-columns:1fr;padding-top:42px}.so-hero-card{min-height:190px}.so-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.so-sports{grid-template-columns:1fr}.so-top{align-items:flex-start;flex-direction:column}.so-heading{align-items:flex-start;flex-direction:column}}
        @media(max-width:480px){.so-wrap{width:min(100% - 24px,1180px)}.so-grid{grid-template-columns:1fr}.so-nav{width:100%}.so-nav a{flex:1;text-align:center}.so-hero h1{font-size:32px}}
      `}</style>

      <div className="so-wrap">
        <header className="so-top">
          <Link href="/sports-os" className="so-brand" aria-label="صفحه اصلی متاتیا اسپرت او اس">
            <span className="so-mark">M</span>
            <span><strong>METATYA</strong><small>SPORTS OPERATING SYSTEM</small></span>
          </Link>
          <nav className="so-nav" aria-label="دسترسی سریع">
            <Link href="/portal">درگاه عمومی</Link>
            <Link href="/core">هسته مرکزی</Link>
            <Link href="/login?next=%2Fadmin">ورود مدیران</Link>
          </nav>
        </header>

        <section className="so-hero">
          <div>
            <span className="so-kicker">SHARED CORE · MULTI-SPORT · MULTI-TENANT</span>
            <h1>مدیریت یکپارچه ورزش،<br /><span>در یک هسته هوشمند</span></h1>
            <p>METATYA SPORTS OS زیرساخت مشترک مدیریت سازمان‌ها، ورزشکاران، رویدادها و خدمات ورزشی است. هر رشته هویت و فضای مدیریتی مستقل دارد و از قابلیت‌های مشترک سامانه استفاده می‌کند.</p>
            <div className="so-actions">
              <Link className="so-btn primary" href="/portal">ورود به درگاه عمومی</Link>
              <Link className="so-btn" href="/core">مشاهده هسته مرکزی</Link>
              <Link className="so-btn" href="/login?next=%2Fadmin">ورود مدیران</Link>
            </div>
          </div>
          <div className="so-hero-card">
            <small>THE CENTRAL SPORTS PLATFORM</small>
            <div className="so-orbit"><span>SPORTS</span></div>
            <small>ONE CORE · INDEPENDENT SPORTS DOMAINS</small>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">PLATFORM ENTRY POINTS</span><h2>درگاه‌های اصلی سامانه</h2><p>دسترسی مستقیم به مسیرهای موجود در نسخه فعلی پروژه.</p></div></div>
          <div className="so-grid">
            {entryPoints.map((item) => (
              <Link className="so-card" href={item.href} key={item.mark}>
                <div className="so-card-top"><span className="so-number">{item.mark}</span><span aria-hidden="true">↙</span></div>
                <h3>{item.title}</h3><p>{item.detail}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SPORT DOMAINS</span><h2>زیرسیستم‌های تخصصی ورزشی</h2><p>هر رشته با مسیر اختصاصی خود، بر بستر هسته مشترک.</p></div></div>
          <div className="so-sports">
            <Link href="/portal" className="so-sport"><span>SPORT DOMAIN 01</span><b>تیراندازی ایلام</b><small>درگاه عمومی و خدمات ورزشی استان ایلام</small><span>ورود به زیرسیستم ←</span></Link>
            <Link href="/football/dashboard" className="so-sport"><span>SPORT DOMAIN 02</span><b>فوتبال</b><small>داشبورد تخصصی فوتبال در ساختار چندرشته‌ای</small><span>ورود به داشبورد ←</span></Link>
            <Link href="/volleyball" className="so-sport"><span>SPORT DOMAIN 03</span><b>والیبال</b><small>زیرسیستم والیبال و قابلیت‌های تخصصی آن</small><span>ورود به زیرسیستم ←</span></Link>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SHARED CORE · 01–15</span><h2>۱. هسته مشترک مرکزی</h2><p>۱۵ قابلیت پایه مطابق نقشه مرجع؛ مسیرها فقط به صفحات موجود متصل شده‌اند.</p></div></div>
          <div className="so-grid">
            {[
              ["مدیریت سازمان‌ها","هیئت‌ها، فدراسیون‌ها و واحدها","/global-sites"],
              ["مدیریت کاربران","حساب‌های کاربری و ورود","/login?next=%2Fadmin"],
              ["نقش‌ها و دسترسی‌ها","RBAC و سطح دسترسی","/core"],
              ["امنیت و تفکیک داده","Tenant Isolation و RLS","/core"],
              ["رجیستری ماژول‌ها","مدیریت فعال‌سازی قابلیت‌ها","/core"],
              ["بانک اطلاعات اعضا","پرونده ورزشکاران و اعضا","/portal/athlete"],
              ["مدیریت مربیان","پرونده و سوابق مربیان","/admin/coaches"],
              ["مدیریت داوران","پرونده و سوابق داوران","/admin/referees"],
              ["فهرست رشته‌ها","ساختار رشته‌های ورزشی","/directory"],
              ["باشگاه‌ها و مراکز","مدیریت باشگاه‌ها و مراکز","/directory"],
              ["مسابقات و رویدادها","تعریف و مدیریت رویداد","/portal#calendar"],
              ["ثبت‌نام و عضویت","درخواست‌ها و ثبت‌نام‌ها","/portal"],
              ["نتایج رسمی","ثبت و انتشار نتایج","/portal"],
              ["اخبار و اطلاعیه‌ها","مدیریت محتوای رسمی","/announcements"],
              ["تالار افتخارات","سوابق و قهرمانان","/hall-of-fame"]
            ].map((m,i)=><Link className="so-card" href={m[2]} key={m[0]}><div className="so-card-top"><span className="so-number">{String(i+1).padStart(2,"0")}</span><span aria-hidden="true">↙</span></div><h3>{m[0]}</h3><p>{m[1]}</p><em>ورود به بخش موجود · عملیات سرتاسری تأییدنشده</em></Link>)}
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">ADMIN OPERATIONS · 16–25</span><h2>۲. ماژول‌های مدیریتی و عملیاتی</h2><p>قابلیت‌های مدیریتی مصوب در کنسول مرکزی.</p></div></div>
          <div className="so-grid">
            {[
              ["مدیریت افتخارات","مدال‌ها، احکام و گواهی‌ها","/honors"],
              ["استعدادیابی","شناسایی و ارزیابی استعداد","/talent-development"],
              ["سالن‌ها و اماکن","ثبت، مدیریت و رزرو","/facilities"],
              ["مالی و پرداخت","شهریه، هزینه و پرداخت","/admin"],
              ["مکاتبات","نامه‌ها و درخواست‌های اداری","/inquiries"],
              ["اموال و دارایی‌ها","تجهیزات و موجودی","/admin"],
              ["ارتباطات","پیام‌ها و اطلاع‌رسانی","/announcements"],
              ["گزارش‌ها و تحلیل","آمار و داشبورد مدیریتی","/reports"],
              ["مدیریت درگاه‌ها","سایت‌های عمومی زیرمجموعه","/global-sites"],
              ["تنظیمات و امنیت","تنظیمات و کنترل دسترسی","/core"]
            ].map((m,i)=><Link className="so-card" href={m[2]} key={m[0]}><div className="so-card-top"><span className="so-number">{String(i+16).padStart(2,"0")}</span><span aria-hidden="true">↙</span></div><h3>{m[0]}</h3><p>{m[1]}</p><em>ورود به بخش موجود · عملیات سرتاسری تأییدنشده</em></Link>)}
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SHARED SERVICES</span><h2>۴. زیرسیستم‌های خدماتی مشترک</h2><p>دسترسی بر اساس نقش کاربران سامانه.</p></div></div>
          <div className="so-grid">
            {[
              ["پرتال ورزشکاران","ورزشکاران","/portal/athlete"],
              ["میز کار مربیان","مربیان","/admin/coaches"],
              ["میز کار داوران","داوران","/admin/referees"],
              ["پنل باشگاه‌ها","مدیران باشگاه","/directory"],
              ["درگاه عمومی","مردم و مخاطبان","/portal"],
              ["پنل مدیریت هیئت","مدیران و کارشناسان","/admin"]
            ].map((m,i)=><Link className="so-card" href={m[2]} key={m[0]}><div className="so-card-top"><span className="so-number">0{i+1}</span><span aria-hidden="true">↙</span></div><h3>{m[0]}</h3><p>کاربران اصلی: {m[1]}</p></Link>)}
            <article className="so-card"><div className="so-card-top"><span className="so-number">07</span><span>—</span></div><h3>بازار استعداد ورزشی</h3><p>ورزشکاران و حامیان</p><em>مسیر مستقل بازار هنوز ایجاد نشده است.</em></article>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SPORT-SPECIFIC SYSTEMS</span><h2>۳. زیرسیستم‌های تخصصی رشته‌ها</h2><p>هر رشته با درگاه عمومی و پنل تخصصی مستقل، متصل به هسته مشترک.</p></div></div>
          <div className="so-grid">
            <Link className="so-card" href="/portal"><div className="so-card-top"><span className="so-number">01</span><span>↙</span></div><h3>تیراندازی ایلام · مرجع توسعه</h3><p>رشته‌ها و رده‌ها، ورزشکاران، مسابقات، نتایج، مربیان و داوران، باشگاه‌ها، افتخارات، اخبار و عضویت.</p><em>ورود به درگاه موجود · عملیات سرتاسری تأییدنشده</em></Link>
            <Link className="so-card" href="/football/dashboard"><div className="so-card-top"><span className="so-number">02</span><span>↙</span></div><h3>فوتبال</h3><p>تیم‌ها، بازیکنان، کادر فنی، لیگ‌ها، برنامه بازی‌ها، نتایج، رده‌بندی و سوابق.</p><em>ورود به داشبورد موجود · عملیات سرتاسری تأییدنشده</em></Link>
            <Link className="so-card" href="/volleyball"><div className="so-card-top"><span className="so-number">03</span><span>↙</span></div><h3>والیبال</h3><p>تیم‌ها، بازیکنان، مربیان، داوران، مسابقات، برنامه بازی‌ها، نتایج و آمار.</p><em>ورود به زیرسیستم موجود · عملیات سرتاسری تأییدنشده</em></Link>
            <article className="so-card"><div className="so-card-top"><span className="so-number">04</span><span>+</span></div><h3>سایر رشته‌های ورزشی</h3><p>افزودن رشته‌های جدید با ماژول تخصصی مستقل و استفاده از هسته مشترک.</p><em>قابل توسعه · رشته جدید هنوز ایجاد نشده است</em></article>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SYSTEM CONNECTION MAP</span><h2>۵. نقشه ارتباط اجزای سامانه</h2><p>هسته مشترک، درگاه‌ها و زیرسیستم‌های تخصصی در یک ساختار چندسازمانی.</p></div></div>
          <div className="so-card">
            <div className="so-pills"><span className="so-pill">METATYA SPORTS OS</span><span className="so-pill">Shared Core</span><span className="so-pill">Auth · RBAC · RLS</span><span className="so-pill">Members · Clubs · Coaches · Referees</span><span className="so-pill">Events · Registration · Results</span><span className="so-pill">News · Honors · Reports</span><span className="so-pill">Finance · Facilities · Correspondence</span><span className="so-pill">Module Registry</span></div>
            <div className="so-pills" style={{marginTop:14}}><span className="so-pill">Public Portal</span><span className="so-pill">Admin Console</span><span className="so-pill">Athlete Portal</span><span className="so-pill">Talent Marketplace · مسیر مستقل ایجاد نشده</span></div>
            <div className="so-pills" style={{marginTop:14}}><span className="so-pill">Shooting OS</span><span className="so-pill">Football OS</span><span className="so-pill">Volleyball OS</span><span className="so-pill">Other Sports</span></div>
          </div>
        </section>

        <section className="so-section">
          <div className="so-heading"><div><span className="so-kicker">SPORT OPERATIONS</span><h2>حوزه‌های عملیاتی مشترک</h2><p>مسیرهای موجود برای خدمات تخصصی و مدیریتی.</p></div></div>
          <div className="so-pills">
            {operationalAreas.map((area) => <Link className="so-pill" href={area.href} key={area.title}>{area.title} ↙</Link>)}
          </div>
        </section>

        <div className="so-note">
          شفافیت وضعیت: این صفحه، مرکز ناوبری و معرفی ساختار سامانه است. وضعیت «تأییدنشده» یعنی عملیات کامل هر ماژول هنوز با شواهد سرتاسری تأیید نشده است؛ این برچسب به‌معنی حذف یا غیرفعال‌بودن کد و اطلاعات موجود نیست.
        </div>

        <footer className="so-footer">
          <span>METATYA SPORTS OS · CENTRAL PLATFORM</span>
          <span>Shared Core / Multi-Sport / Multi-Tenant</span>
          <Link href="/portal">بازگشت به درگاه عمومی</Link>
        </footer>
      </div>
    </main>
  );
}
