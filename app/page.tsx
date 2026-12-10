"use client";

import Link from "next/link";

const sports = [
  {
    number: "01",
    icon: "◎",
    title: "تیراندازی",
    subtitle: "هیئت تیراندازی استان ایلام",
    description: "دسترسی به اخبار، مسابقات، نتایج تأییدشده و خدمات عمومی هیئت.",
    href: "/portal",
    status: "درگاه موجود",
    available: true,
  },
  {
    number: "02",
    icon: "⚽",
    title: "فوتبال",
    subtitle: "پورتال مستقل فوتبال",
    description: "درگاه عمومی مستقل این رشته پس از تکمیل و تأیید مسیر انتشار فعال می‌شود.",
    href: "",
    status: "در حال آماده‌سازی",
    available: false,
  },
  {
    number: "03",
    icon: "🏐",
    title: "والیبال",
    subtitle: "پورتال مستقل والیبال",
    description: "اطلاعات و خدمات والیبال در فضای مستقل و با دسترسی جداگانه ارائه خواهد شد.",
    href: "",
    status: "در حال آماده‌سازی",
    available: false,
  },
];

export const metadata = {
  title: "METATYA SPORTS OS | درگاه مرکزی ورزش",
  description: "درگاه مرکزی سامانه هوشمند مدیریت ورزش؛ دسترسی به پورتال‌های مستقل رشته‌های ورزشی.",
};

export default function SportsGatewayPage() {
  return (
    <main className="gateway" dir="rtl">
      <header className="gateway-header">
        <Link href="/" className="gateway-brand" aria-label="صفحه اصلی متاتیا اسپرت">
          <span className="gateway-mark">M</span>
          <span className="gateway-brand-copy">
            <strong>METATYA</strong>
            <small>SPORTS MANAGEMENT OS</small>
          </span>
        </Link>
        <nav className="gateway-nav" aria-label="ناوبری اصلی">
          <a href="#sports">رشته‌های ورزشی</a>
          <a href="#about">درباره سامانه</a>
          <Link href="/login" className="gateway-login">ورود مدیران</Link>
        </nav>
      </header>

      <section className="gateway-hero">
        <div className="gateway-copy">
          <span className="gateway-eyebrow"><i /> THE CENTRAL SPORTS GATEWAY</span>
          <h1>یک درگاه مرکزی؛<br /><em>مسیر مستقل هر رشته</em></h1>
          <p>
            به METATYA SPORTS OS خوش آمدید؛ نقطه ورود یکپارچه به خدمات و پورتال‌های عمومی ورزش.
            هر هیئت، فضای مستقل خود را دارد و اطلاعات و دسترسی‌های رشته‌ها از یکدیگر جدا می‌مانند.
          </p>
          <div className="gateway-actions">
            <a className="gateway-primary" href="#sports">انتخاب رشته ورزشی <span>←</span></a>
            <a className="gateway-secondary" href="#about">آشنایی با سامانه</a>
          </div>
          <div className="gateway-points">
            <span>پورتال‌های مستقل</span>
            <span>مدیریت یکپارچه</span>
            <span>حفظ حریم اطلاعات</span>
          </div>
        </div>
        <div className="gateway-visual" aria-label="نشان مرکزی متاتیا اسپرت">
          <div className="gateway-orbit orbit-one" />
          <div className="gateway-orbit orbit-two" />
          <div className="gateway-core">
            <span>METATYA</span>
            <strong>SPORTS</strong>
            <small>MANAGEMENT OS</small>
          </div>
          <span className="orbit-label label-top">ONE GATEWAY</span>
          <span className="orbit-label label-bottom">MANY SPORTS</span>
        </div>
      </section>

      <section className="gateway-sports" id="sports">
        <div className="gateway-section-head">
          <div>
            <span className="gateway-eyebrow">SPORTS DIRECTORY</span>
            <h2>ورزش موردنظر خود را انتخاب کنید</h2>
            <p>برای ورود به پورتال عمومی هر رشته، کارت همان رشته را انتخاب کنید.</p>
          </div>
          <span className="gateway-count">۰۳ رشته در فهرست</span>
        </div>
        <div className="gateway-grid">
          {sports.map((sport) => (
            <article className={`gateway-card ${sport.available ? "is-available" : "is-pending"}`} key={sport.number}>
              <div className="gateway-card-top">
                <span className="gateway-card-number">{sport.number}</span>
                <span className="gateway-card-icon" aria-hidden="true">{sport.icon}</span>
              </div>
              <div className="gateway-card-copy">
                <span className="gateway-card-subtitle">{sport.subtitle}</span>
                <h3>{sport.title}</h3>
                <p>{sport.description}</p>
              </div>
              <div className="gateway-card-bottom">
                <span className={`gateway-status ${sport.available ? "status-live" : "status-pending"}`}>
                  <i />{sport.status}
                </span>
                {sport.available ? (
                  <Link href={sport.href} className="gateway-card-link">ورود به پورتال <span>←</span></Link>
                ) : (
                  <span className="gateway-card-disabled">لینک عمومی هنوز فعال نیست</span>
                )}
              </div>
            </article>
          ))}
        </div>
        <p className="gateway-note">فهرست رشته‌ها قابل توسعه است؛ لینک هر پورتال فقط پس از آماده‌سازی و تأیید مسیر عمومی فعال خواهد شد.</p>
      </section>

      <section className="gateway-about" id="about">
        <div className="gateway-about-symbol">M<span>+</span></div>
        <div>
          <span className="gateway-eyebrow">ONE PLATFORM · SEPARATE PORTALS</span>
          <h2>ساختار مشترک، استقلال هر هیئت</h2>
          <p>
            هسته مدیریتی METATYA امکانات مشترک را فراهم می‌کند؛ اما هر رشته و هیئت،
            پورتال عمومی، کاربران و داده‌های اختصاصی خود را دارد. این درگاه فقط نقطه ورود
            است و جایگزین پورتال مستقل هیچ رشته‌ای نمی‌شود.
          </p>
        </div>
        <div className="gateway-about-tags"><span>امنیت و تفکیک دسترسی</span><span>خدمات عمومی</span><span>قابلیت توسعه</span></div>
      </section>

      <footer className="gateway-footer">
        <Link href="/" className="gateway-footer-brand">METATYA <b>SPORTS OS</b></Link>
        <span>درگاه مرکزی خدمات و مدیریت ورزش</span>
        <span>© METATYA</span>
      </footer>

      <style jsx>{`
        .gateway{--bg:#060d0b;--panel:#0c1713;--line:rgba(190,224,205,.13);--muted:#9aada2;--green:#00f09a;min-height:100vh;color:#eff8f2;background:radial-gradient(ellipse at 77% 8%,#123d2b 0%,#091712 31%,#060d0b 70%);font-family:Vazirmatn,Tahoma,sans-serif;overflow:hidden}
        .gateway-header{max-width:1440px;margin:auto;padding:22px clamp(18px,5vw,72px);display:flex;align-items:center;justify-content:space-between;gap:22px;border-bottom:1px solid var(--line)}
        .gateway-brand{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}.gateway-mark{width:43px;height:43px;display:grid;place-items:center;border-radius:13px;background:linear-gradient(145deg,#a5ffd4,#00bd79);color:#042116;font-size:24px;font-weight:900}.gateway-brand-copy strong{display:block;font-size:16px;letter-spacing:.13em}.gateway-brand-copy small{display:block;margin-top:4px;color:#8ba99a;font-size:8px;letter-spacing:.17em}
        .gateway-nav{display:flex;align-items:center;gap:27px}.gateway-nav a{color:#c3d5ca;text-decoration:none;font-size:11px}.gateway-nav a:hover{color:var(--green)}.gateway-nav .gateway-login{padding:10px 15px;border:1px solid #287d56;border-radius:9px;color:#a7f5cb}
        .gateway-hero{max-width:1440px;min-height:510px;margin:auto;padding:72px clamp(18px,7vw,105px) 60px;display:grid;grid-template-columns:1.1fr .9fr;align-items:center;gap:35px}
        .gateway-eyebrow{display:inline-flex;align-items:center;gap:9px;color:#71e9ae;font-size:9px;font-weight:800;letter-spacing:.17em}.gateway-eyebrow i,.gateway-status i{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 13px #00f09a88}
        .gateway-copy h1{margin:19px 0 15px;font-size:clamp(38px,5.3vw,66px);line-height:1.42;letter-spacing:-.045em}.gateway-copy h1 em{color:var(--green);font-style:normal}.gateway-copy>p{max-width:660px;color:var(--muted);font-size:13px;line-height:2.35}
        .gateway-actions{display:flex;flex-wrap:wrap;gap:11px;margin-top:28px}.gateway-primary,.gateway-secondary{min-height:46px;padding:12px 19px;border-radius:10px;display:inline-flex;align-items:center;gap:15px;text-decoration:none;font-size:11px;font-weight:800}.gateway-primary{background:linear-gradient(135deg,#a5ffd4,#00ce83);color:#042116}.gateway-secondary{border:1px solid var(--line);background:#102019;color:#d7e8dd}.gateway-points{display:flex;flex-wrap:wrap;gap:20px;margin-top:28px;color:#a5c6b2;font-size:9px}.gateway-points span:before{content:"✓";color:var(--green);margin-left:7px}
        .gateway-visual{position:relative;min-height:365px;display:grid;place-items:center}.gateway-orbit{position:absolute;border:1px solid #49d99635;border-radius:50%;transform:rotate(-25deg)}.orbit-one{width:300px;height:300px}.orbit-two{width:390px;height:210px;border-color:#49d99628;transform:rotate(32deg)}.gateway-core{z-index:1;width:210px;height:210px;border:1px solid #5de7a866;border-radius:50%;background:radial-gradient(circle,#17442e,#0a1912 72%);box-shadow:0 0 0 17px #00f09a08,0 0 0 36px #00f09a05,0 0 65px #00f09a20;display:flex;flex-direction:column;align-items:center;justify-content:center}.gateway-core span{font-size:10px;letter-spacing:.3em;color:#b5e8ca}.gateway-core strong{font-size:34px;letter-spacing:.12em;color:#a1ffd0}.gateway-core small{margin-top:5px;color:#7da58d;font-size:8px;letter-spacing:.2em}.orbit-label{position:absolute;color:#82cba1;font-size:8px;letter-spacing:.18em}.label-top{top:27px;right:15%}.label-bottom{bottom:25px;left:12%}
        .gateway-sports{max-width:1320px;margin:auto;padding:54px 24px 70px;border-top:1px solid var(--line)}.gateway-section-head{display:flex;align-items:end;justify-content:space-between;gap:18px;margin-bottom:24px}.gateway-section-head h2,.gateway-about h2{margin:9px 0;font-size:clamp(21px,3vw,30px)}.gateway-section-head p,.gateway-about p{margin:0;color:var(--muted);font-size:11px;line-height:2.2}.gateway-count{padding:8px 11px;border:1px solid var(--line);border-radius:8px;color:#a9c7b5;font-size:9px;white-space:nowrap}
        .gateway-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}.gateway-card{min-height:260px;padding:21px;border:1px solid var(--line);border-radius:15px;background:linear-gradient(145deg,#10221a,#09130f);display:flex;flex-direction:column;gap:15px}.gateway-card.is-available{border-color:#237c51aa;box-shadow:inset 0 1px #55dc9820}.gateway-card-top{display:flex;align-items:center;justify-content:space-between}.gateway-card-number{color:#658675;font-size:10px;letter-spacing:.12em}.gateway-card-icon{width:42px;height:42px;display:grid;place-items:center;border:1px solid #34704e;border-radius:12px;background:#143323;color:#8df1b9;font-size:22px}.gateway-card-subtitle{color:#84a996;font-size:9px}.gateway-card h3{margin:7px 0;font-size:23px}.gateway-card-copy p{margin:0;color:var(--muted);font-size:10px;line-height:2.1}.gateway-card-bottom{margin-top:auto;padding-top:14px;border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.gateway-status{display:inline-flex;align-items:center;gap:7px;color:#9aab9f;font-size:9px}.gateway-status i{width:6px;height:6px;background:#a58c4d;box-shadow:none}.gateway-status.status-live{color:#9af0bd}.gateway-status.status-live i{background:var(--green);box-shadow:0 0 10px #00f09a88}.gateway-card-link{color:#8ef2b8;text-decoration:none;font-size:10px;font-weight:800}.gateway-card-link span{margin-right:5px}.gateway-card-disabled{color:#71877a;font-size:9px}.gateway-note{margin:18px 0 0;color:#82978a;font-size:9px;line-height:2}
        .gateway-about{max-width:1272px;margin:0 auto 55px;padding:27px 30px;border:1px solid #2b6d4a88;border-radius:17px;background:linear-gradient(110deg,#102b1e,#0a1711);display:grid;grid-template-columns:auto 1fr;align-items:center;gap:18px 25px}.gateway-about-symbol{width:62px;height:62px;display:grid;place-items:center;border:1px solid #3a9a66;border-radius:17px;color:#9bffca;font-size:30px;font-weight:900}.gateway-about-symbol span{color:var(--green)}.gateway-about p{max-width:850px}.gateway-about-tags{grid-column:2;display:flex;flex-wrap:wrap;gap:8px}.gateway-about-tags span{padding:6px 10px;border:1px solid var(--line);border-radius:30px;color:#a7cbb5;font-size:9px}
        .gateway-footer{max-width:1440px;margin:auto;padding:22px clamp(18px,5vw,72px);border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:15px;color:#758d7e;font-size:9px}.gateway-footer-brand{color:#d8e9de;text-decoration:none;letter-spacing:.1em}.gateway-footer-brand b{color:#71e9ae}
        @media(max-width:850px){.gateway-hero{grid-template-columns:1fr;padding-top:48px}.gateway-visual{min-height:310px}.gateway-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.gateway-about{margin-inline:18px}}
        @media(max-width:600px){.gateway-header{align-items:flex-start;flex-direction:column;padding:15px}.gateway-nav{width:100%;justify-content:space-between;gap:10px}.gateway-nav a{font-size:10px}.gateway-hero{padding:42px 18px 35px;gap:10px}.gateway-copy h1{font-size:39px}.gateway-copy>p{font-size:11px}.gateway-visual{min-height:270px}.orbit-one{width:235px;height:235px}.orbit-two{width:300px;height:165px}.gateway-core{width:170px;height:170px}.gateway-core strong{font-size:27px}.gateway-section-head{align-items:flex-start;flex-direction:column}.gateway-sports{padding:38px 15px 48px}.gateway-grid{grid-template-columns:1fr}.gateway-card{min-height:230px}.gateway-about{margin:0 14px 35px;padding:20px;grid-template-columns:1fr}.gateway-about-tags{grid-column:1}.gateway-footer{align-items:flex-start;flex-direction:column}}
      `}</style>
    </main>
  );
}
