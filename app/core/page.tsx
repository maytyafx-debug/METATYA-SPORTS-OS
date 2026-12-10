import Link from "next/link";

const modules = [
  { title: "هویت و دسترسی", en: "Identity & Access", desc: "ورود، کاربران، نقش‌ها و مجوزهای مبتنی بر مسئولیت", icon: "◈", state: "زیرساخت مشترک" },
  { title: "سازمان و حکمرانی", en: "Organization & Governance", desc: "هیئت‌ها، واحدها، باشگاه‌ها و محدوده مسئولیت", icon: "⌘", state: "زیرساخت مشترک" },
  { title: "مدیریت رشته‌ها", en: "Sports Domain", desc: "اعضا، ورزشکاران، مربیان، داوران و تیم‌ها", icon: "◎", state: "ماژول دامنه" },
  { title: "رویداد و مسابقات", en: "Events & Competition", desc: "تقویم، ثبت‌نام، رویدادها، نتایج و امتیازدهی", icon: "▦", state: "ماژول دامنه" },
  { title: "گردش‌کار و تأیید", en: "Workflow Engine", desc: "چرخه بررسی، تأیید، انتشار و پیگیری درخواست‌ها", icon: "⟳", state: "خدمات مشترک" },
  { title: "پورتال عمومی", en: "Public Portal", desc: "انتشار محتوای تأییدشده و خدمات عمومی", icon: "▤", state: "درگاه محصول" },
  { title: "گزارش و تحلیل", en: "Analytics", desc: "گزارش‌های مدیریتی و شاخص‌های عملکرد", icon: "▥", state: "خدمات مشترک" },
  { title: "امنیت و ممیزی", en: "Security & Audit", desc: "سیاست‌های دسترسی، ثبت رویداد و ردپای تغییرات", icon: "⬡", state: "زیرساخت مشترک" },
  { title: "اعلان و یکپارچگی", en: "Notifications & API", desc: "اعلان‌ها، API و اتصال سرویس‌های مجاز", icon: "⌁", state: "خدمات مشترک" },
  { title: "فایل و اسناد", en: "Files & Documents", desc: "مدیریت فایل‌ها و اسناد سازمانی", icon: "▧", state: "خدمات مشترک" },
  { title: "اشتراک و خدمات", en: "Subscription Services", desc: "مدیریت پلن‌ها و دسترسی خدماتی", icon: "◇", state: "نقشه راه" },
  { title: "تنظیمات مرکزی", en: "Core Settings", desc: "پیکربندی سیاست‌ها و تنظیمات سطح سامانه", icon: "⚙", state: "زیرساخت مشترک" },
];

const sports = [
  { name: "تیراندازی", en: "SHOOTING", href: "/portal", tag: "اولین محصول" },
  { name: "فوتبال", en: "FOOTBALL", href: "/football", tag: "ماژول رشته‌ای" },
  { name: "والیبال", en: "VOLLEYBALL", href: "/volleyball", tag: "ماژول رشته‌ای" },
];

export default function SportsCorePage() {
  return (
    <main className="min-h-screen bg-[#070b12] text-white" dir="rtl">
      <div className="pointer-events-none fixed inset-0 opacity-30" aria-hidden="true" style={{ backgroundImage: "radial-gradient(ellipse at 15% 5%, rgba(0,255,157,.18), transparent 38%), radial-gradient(ellipse at 90% 35%, rgba(31,83,130,.22), transparent 40%)" }} />
      <div className="relative mx-auto max-w-7xl px-4 py-7 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.045] px-5 py-4 shadow-2xl shadow-black/20 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-xl border border-[#00ff9d]/40 bg-[#00ff9d]/10 text-2xl font-black text-[#00ff9d]">M</div>
            <div><p className="text-xs font-bold tracking-[.22em] text-[#00ff9d]">METATYA</p><p className="text-sm font-extrabold tracking-wide">SPORTS OPERATING SYSTEM</p></div>
          </div>
          <nav className="flex flex-wrap gap-2 text-xs text-slate-300">
            <a className="rounded-lg px-3 py-2 hover:bg-white/10" href="#core">هسته مرکزی</a>
            <a className="rounded-lg px-3 py-2 hover:bg-white/10" href="#sports">رشته‌های ورزشی</a>
            <a className="rounded-lg px-3 py-2 hover:bg-white/10" href="#architecture">معماری</a>
          </nav>
          <span className="rounded-full border border-[#00ff9d]/30 bg-[#00ff9d]/10 px-3 py-1.5 text-xs font-bold text-[#00ff9d]">CORE FOUNDATION</span>
        </header>

        <section className="grid gap-8 py-16 lg:grid-cols-[1.2fr_.8fr] lg:items-center lg:py-24">
          <div>
            <p className="mb-4 text-xs font-bold tracking-[.3em] text-[#00ff9d]">ONE CORE · MULTIPLE SPORTS DOMAINS</p>
            <h1 className="max-w-3xl text-4xl font-black leading-[1.5] sm:text-5xl lg:text-6xl">هسته مرکزی مدیریت هوشمند ورزش</h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">یک زیرساخت مشترک برای مدیریت سازمان‌ها، رشته‌ها، رویدادها و خدمات ورزشی؛ با مرزبندی دسترسی و ماژول‌های تخصصی در یک سامانه یکپارچه.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#core" className="rounded-xl bg-[#00ff9d] px-6 py-3 font-extrabold text-[#04130d] shadow-lg shadow-[#00ff9d]/15">مشاهده اجزای هسته</a>
              <a href="#sports" className="rounded-xl border border-white/15 bg-white/5 px-6 py-3 font-bold text-white hover:bg-white/10">رشته‌های ورزشی</a>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-3xl border border-[#00ff9d]/20 bg-gradient-to-br from-[#10251f] via-[#0c1722] to-[#111827] p-6 shadow-2xl shadow-black/40">
            <div className="absolute -left-12 -top-12 h-48 w-48 rounded-full border border-[#00ff9d]/20" />
            <div className="absolute -left-5 -top-5 h-32 w-32 rounded-full border border-[#00ff9d]/20" />
            <div className="relative grid aspect-square place-items-center">
              <div className="grid h-48 w-48 place-items-center rounded-full border border-[#00ff9d]/50 bg-[#00ff9d]/[0.07] shadow-[0_0_80px_rgba(0,255,157,.12)] sm:h-56 sm:w-56">
                <div className="grid h-36 w-36 place-items-center rounded-full border border-white/15 bg-[#0b121b] text-center sm:h-44 sm:w-44"><span className="text-4xl font-black text-[#00ff9d]">M</span><span className="text-[10px] font-bold tracking-[.25em] text-slate-300">SPORTS CORE</span></div>
              </div>
              <span className="absolute right-2 top-8 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200">IDENTITY</span>
              <span className="absolute bottom-8 right-0 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200">SPORTS DOMAIN</span>
              <span className="absolute left-0 top-1/2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200">SECURITY</span>
              <span className="absolute bottom-8 left-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200">ANALYTICS</span>
            </div>
            <p className="relative text-center text-xs text-slate-400">هسته مشترک · سرویس‌های مرکزی · ماژول‌های تخصصی</p>
          </div>
        </section>

        <section id="core" className="scroll-mt-8 py-8">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold tracking-[.25em] text-[#00ff9d]">CENTRAL PLATFORM</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">اجزای هسته مرکزی</h2></div><p className="text-sm text-slate-400">۱۲ حوزه معماری در یک سامانه</p></div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {modules.map((m) => <article key={m.en} className="group rounded-2xl border border-white/10 bg-white/[0.045] p-5 backdrop-blur-lg transition hover:-translate-y-1 hover:border-[#00ff9d]/40 hover:bg-white/[0.07]">
              <div className="flex items-start justify-between"><span className="grid h-11 w-11 place-items-center rounded-xl border border-[#00ff9d]/25 bg-[#00ff9d]/10 text-xl text-[#00ff9d]">{m.icon}</span><span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-slate-400">{m.state}</span></div>
              <h3 className="mt-5 text-lg font-extrabold">{m.title}</h3><p className="mt-1 text-[10px] font-bold tracking-[.15em] text-[#00ff9d]/75">{m.en}</p><p className="mt-3 text-sm leading-7 text-slate-400">{m.desc}</p>
            </article>)}
          </div>
        </section>

        <section id="sports" className="scroll-mt-8 py-14">
          <div className="mb-7"><p className="text-xs font-bold tracking-[.25em] text-[#00ff9d]">SPORTS DOMAINS</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">ماژول‌های رشته‌ای</h2><p className="mt-2 text-sm text-slate-400">هر رشته درون همین سامانه و با قواعد تخصصی خود فعالیت می‌کند.</p></div>
          <div className="grid gap-4 md:grid-cols-3">{sports.map(s => <article key={s.en} className="rounded-2xl border border-white/10 bg-[#101923]/80 p-6"><p className="text-[10px] font-bold tracking-[.2em] text-[#00ff9d]">{s.en}</p><h3 className="mt-3 text-2xl font-black">{s.name}</h3><p className="mt-2 text-xs text-slate-400">{s.tag}</p><Link href={s.href} className="mt-6 inline-flex rounded-lg border border-white/15 px-4 py-2 text-xs font-bold hover:border-[#00ff9d]/50 hover:text-[#00ff9d]">رفتن به بخش رشته ←</Link></article>)}</div>
        </section>

        <section id="architecture" className="rounded-3xl border border-[#00ff9d]/20 bg-gradient-to-l from-[#00ff9d]/[0.08] to-white/[0.025] p-6 sm:p-9">
          <p className="text-xs font-bold tracking-[.25em] text-[#00ff9d]">ARCHITECTURE PRINCIPLES</p><h2 className="mt-3 text-2xl font-black">یک هسته؛ ماژول‌های تخصصی؛ مرزهای دسترسی روشن</h2>
          <div className="mt-6 grid gap-4 text-sm leading-7 text-slate-300 sm:grid-cols-2"><p>• هویت، کاربران، نقش‌ها و سیاست‌های امنیتی مشترک</p><p>• داده‌ها و عملیات در محدوده مجوزهای سازمانی</p><p>• قواعد و گردش‌کارهای تخصصی برای هر رشته</p><p>• انتشار عمومی فقط برای محتوای تأییدشده</p></div>
        </section>
        <footer className="flex flex-wrap justify-between gap-3 py-8 text-xs text-slate-500"><span>© METATYA SPORTS OS</span><span>CORE FOUNDATION · UI PREVIEW</span></footer>
      </div>
    </main>
  );
}
