import Link from "next/link";
import { notFound } from "next/navigation";

const modules = {
  organization: {
    title: "ساختار سازمانی",
    description: "مدیریت ساختار استانی، واحدها، محدوده فعالیت و ارتباطات سازمانی.",
    status: "نیازمند تکمیل",
    roadmap: ["تعیین مدل و سطوح سازمانی", "تعریف عضویت و دسترسی هر سطح", "پیاده‌سازی گردش‌کار و آزمون جداسازی داده‌ها"],
  },
  coaches: {
    title: "بانک اطلاعات مربیان",
    description: "پرونده تخصصی مربیان، مدارک، سوابق فعالیت و وضعیت اعتبار.",
    status: "در نقشه اجرا",
    roadmap: ["تعریف پرونده و مدارک مربی", "اعتبارسنجی صلاحیت و سوابق", "اتصال کنترل‌شده به تیم‌ها و برنامه‌ها"],
  },
  referees: {
    title: "بانک اطلاعات داوران",
    description: "پرونده عوامل داوری، درجات حرفه‌ای، مدارک و سوابق ارزیابی.",
    status: "در نقشه اجرا",
    roadmap: ["تعریف پرونده و درجات", "تخصیص به رویدادها", "ثبت ارزیابی و سوابق"],
  },
  competitions: {
    title: "مدیریت مسابقات و ثبت‌نام",
    description: "تقویم رقابت‌ها، دریافت درخواست، بررسی مدارک و نهایی‌سازی ثبت‌نام.",
    status: "نیازمند API اختصاصی",
    roadmap: ["تعریف رویداد و شرایط ثبت‌نام", "دریافت و بررسی درخواست‌ها", "تأیید نهایی و اطلاع‌رسانی"],
  },
  fees: {
    title: "شهریه و پرداخت‌ها",
    description: "تعریف تعرفه، صدور صورتحساب، پیگیری وضعیت و رسید پرداخت.",
    status: "نیازمند اتصال مالی",
    roadmap: ["تعریف تعرفه و صورتحساب", "اتصال امن به درگاه معتبر", "رسید و تطبیق مالی"],
  },
  documents: {
    title: "اسناد و مکاتبات",
    description: "ثبت و پیگیری نامه‌ها، اسناد، ارجاع‌ها و گردش مکاتبات.",
    status: "در نقشه اجرا",
    roadmap: ["ثبت و شماره‌گذاری", "ارجاع و گردش کار", "بایگانی و جست‌وجو"],
  },
  finance: {
    title: "امور مالی",
    description: "بودجه، دریافت‌ها، هزینه‌ها و گزارش‌های مالی با دسترسی تفکیک‌شده.",
    status: "در نقشه اجرا",
    roadmap: ["تعریف سرفصل‌ها و نقش‌های مالی", "ثبت و تأیید اسناد", "گزارش‌گیری و تطبیق"],
  },
  assets: {
    title: "اموال و امکانات",
    description: "فهرست اموال، اماکن، تجهیزات، تحویل و سوابق نگهداری.",
    status: "در نقشه اجرا",
    roadmap: ["ثبت دارایی و مکان", "تحویل و نگهداری", "ممیزی و گزارش"],
  },
  communications: {
    title: "ارتباطات و اطلاع‌رسانی",
    description: "اطلاعیه‌ها، پیام‌ها، اعلان‌ها و یادآوری‌های زمان‌بندی‌شده.",
    status: "در نقشه اجرا",
    roadmap: ["مدیریت اطلاعیه", "تنظیم مخاطب و رضایت", "پیگیری تحویل پیام"],
  },
  security: {
    title: "کاربران و امنیت",
    description: "مدیریت کاربران، نقش‌ها، مجوزها و سوابق رویدادهای حساس.",
    status: "نیازمند تکمیل کنترل دسترسی",
    roadmap: ["تکمیل ماتریس نقش و قابلیت", "تطبیق API و سیاست‌های RLS", "آزمون دسترسی و ثبت رخدادهای ممیزی"],
  },
  settings: {
    title: "تنظیمات سامانه",
    description: "تنظیمات سازمان، تقویم، دسته‌بندی‌ها و پیکربندی ماژول‌ها.",
    status: "در نقشه اجرا",
    roadmap: ["پیکربندی سازمان", "نسخه‌بندی تنظیمات", "تاریخچه و بازگشت کنترل‌شده"],
  },
} as const;

type ModuleSlug = keyof typeof modules;

export default async function ModuleDevelopmentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const moduleInfo = modules[slug as ModuleSlug];
  if (!moduleInfo) notFound();

  return (
    <main className="content-area" style={{ maxWidth: 900, margin: "0 auto", padding: 24 }}>
      <header className="section-heading">
        <div>
          <span className="eyebrow">METATYA SPORTS OS · MODULE STATUS</span>
          <h1>{moduleInfo.title}</h1>
          <p>{moduleInfo.description}</p>
        </div>
        <span className="status-chip status-planned">در حال توسعه</span>
      </header>
      <section className="content-panel">
        <div className="section-heading">
          <div><span className="eyebrow">DEVELOPMENT ROADMAP</span><h2>وضعیت و مراحل تکمیل</h2></div>
          <span className="status-chip">{moduleInfo.status}</span>
        </div>
        <p className="module-note">
          این بخش هنوز برای استفاده عملیاتی فعال نشده است. اطلاعات آزمایشی یا فرم‌های ناقص در این صفحه دریافت نمی‌شوند.
        </p>
        <ol className="module-roadmap">
          {moduleInfo.roadmap.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <div className="form-actions">
          <Link className="button button-primary" href="/">بازگشت به داشبورد مدیریت</Link>
          <Link className="button button-quiet" href="/portal">مشاهده درگاه عمومی</Link>
        </div>
      </section>
    </main>
  );
}
