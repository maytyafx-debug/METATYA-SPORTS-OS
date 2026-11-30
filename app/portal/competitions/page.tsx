import CompetitionRegistration from "./competition-registration";

export const metadata = {
  title: "ثبت‌نام مسابقات | درگاه ورزش استان ایلام",
  description: "مشاهده رویدادهای منتشرشده، ارسال درخواست شرکت و پیگیری وضعیت ثبت‌نام مسابقات",
};

export default function CompetitionsPage() {
  return (
    <main className="public-portal" dir="rtl">
      <section className="public-section">
        <div className="public-section-heading">
          <span className="public-eyebrow">COMPETITION REGISTRATION</span>
          <h1>ثبت‌نام و پیگیری مسابقات</h1>
          <p>برای ارسال درخواست، با حساب فعال ورزشکار وارد شوید. تأیید نهایی پس از بررسی مسئول مجاز انجام می‌شود.</p>
        </div>
        <CompetitionRegistration />
      </section>
    </main>
  );
}
