import Link from "next/link";
import { notFound } from "next/navigation";
import { getSportsModule } from "@/lib/platform/module-registry";

export default async function ModuleDevelopmentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const moduleInfo = getSportsModule(slug);
  if (!moduleInfo) notFound();

  return (
    <main className="content-area" style={{ maxWidth: 900, margin: "0 auto", padding: 24 }}>
      <header className="section-heading">
        <div>
          <span className="eyebrow">METATYA SPORTS OS · MODULE STATUS</span>
          <h1>{moduleInfo.title}</h1>
          <p>{moduleInfo.description}</p>
        </div>
        <span className="status-chip status-live">{slug === "competitions" ? "فعال" : "در حال توسعه"}</span>
      </header>
      <section className="content-panel">
        <div className="section-heading">
          <div><span className="eyebrow">DEVELOPMENT ROADMAP</span><h2>وضعیت و مراحل تکمیل</h2></div>
          <span className="status-chip">{moduleInfo.statusLabel}</span>
        </div>
        <p className="module-note">
          {slug === "competitions"
            ? "مدیریت مسابقات، انتشار شرایط ثبت‌نام، دریافت درخواست ورزشکاران و بررسی و تأیید یا رد درخواست‌ها در دسترس است."
            : "این بخش هنوز برای استفاده عملیاتی فعال نشده است. اطلاعات آزمایشی یا فرم‌های ناقص در این صفحه دریافت نمی‌شوند."}
        </p>
        {slug === "competitions" && (
          <>
            <div className="form-actions">
              <Link className="button button-primary" href="/admin/competitions">ورود به مدیریت مسابقات و ثبت‌نام</Link>
            </div>
            <div className="form-actions"><Link className="button button-quiet" href="/portal/competitions">ورود به درگاه ثبت‌نام ورزشکاران</Link></div>
          </>
        )}
        <ol className="module-roadmap">
          {moduleInfo.roadmap.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <div className="form-actions">
          <Link className="button button-primary" href="/admin">بازگشت به داشبورد مدیریت</Link>
          <Link className="button button-quiet" href="/portal">مشاهده درگاه عمومی</Link>
        </div>
      </section>
    </main>
  );
}
