import Link from "next/link";

const modules = [
  {
    title: "جست‌وجوی استعدادها",
    description: "فیلتر رشته و شهر در نسخه پایه؛ فیلتر سطح عملکرد و اعتبار پس از فعال‌سازی Reputation Engine.",
    status: "نسخه پایه",
    href: "/marketplace",
  },
  {
    title: "پیشنهاد هوشمند",
    description: "تطبیق کمپین، بودجه و رشته با ورزشکاران واجد شرایط؛ همراه با دلیل و سطح اطمینان پیشنهاد.",
    status: "در مرحله طراحی",
    href: "/api/marketplace/matches",
  },
  {
    title: "مزایده معکوس",
    description: "مشاهده نیازهای اسپانسری ورزشکاران و ثبت پیشنهاد توسط اسپانسرهای تأییدشده.",
    status: "در مرحله طراحی",
    href: "/api/marketplace/opportunities",
  },
  {
    title: "برند و لوگوی حامی",
    description: "نمایش لوگوی برند فقط با قرارداد معتبر، تأیید ورزشکار و بازه زمانی مشخص.",
    status: "در مرحله طراحی",
    href: "/api/marketplace/brand-placements",
  },
  {
    title: "پرداخت و تسویه",
    description: "گردش پرداخت از طریق ارائه‌دهنده مجاز؛ بدون نگهداری مستقیم وجوه توسط متاتیا.",
    status: "نیازمند بررسی حقوقی و اتصال ارائه‌دهنده",
    href: "/api/marketplace/payments",
  },
];

export default function SponsorMarketplaceDashboard() {
  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-10" dir="rtl">
      <header className="space-y-3">
        <p className="text-sm font-semibold tracking-wide text-emerald-600">METATYA SPORTS OS</p>
        <h1 className="text-3xl font-bold">داشبورد اسپانسر</h1>
        <p className="max-w-3xl text-sm leading-7 text-gray-600">
          فضای کاری اسپانسرها برای کشف ورزشکاران، تعریف کمپین، بررسی اعتبار و مدیریت همکاری‌های ورزشی.
          قابلیت‌های پیشرفته تا زمان تکمیل سیاست‌های دسترسی و آزمون امنیتی عمداً غیرفعال هستند.
        </p>
        <Link className="inline-flex rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white" href="/marketplace">
          مشاهده بازار ورزشکاران
        </Link>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        {modules.map((item) => (
          <article key={item.title} className="rounded-2xl border border-gray-200 p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">{item.title}</h2>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700">{item.status}</span>
            </div>
            <p className="text-sm leading-7 text-gray-600">{item.description}</p>
            <Link className="mt-4 inline-block text-sm font-semibold text-emerald-700" href={item.href}>
              {item.href === "/marketplace" ? "ورود به بازار" : "مشاهده وضعیت قابلیت"}
            </Link>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-7 text-amber-950">
        <h2 className="mb-2 font-bold">حفاظت از سرمایه و اطلاعات</h2>
        <p>
          هیچ پرداخت واقعی، کیف پول قابل برداشت، مزایده فعال یا رتبه‌بندی هوشمند از این داشبورد انجام نمی‌شود.
          برای فعال‌سازی، ابتدا باید طرح دیتابیس در محیط ایزوله بررسی شود، سیاست‌های RLS اختصاصی نوشته و آزموده شوند
          و ارائه‌دهنده پرداخت مجاز و شرایط قراردادی آن تأیید شوند.
        </p>
      </section>
    </main>
  );
}
