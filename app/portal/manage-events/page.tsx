import EventRegistrationManager from "./event-registration-manager";

export const metadata = {
  title: "مدیریت ثبت‌نام مسابقات | سامانه مدیریت ورزش",
  description: "مدیریت انتشار رویدادها، ظرفیت و مهلت ثبت‌نام مسابقات",
};

export default function ManageEventsPage() {
  return (
    <main className="public-portal" dir="rtl">
      <section className="public-section">
        <div className="public-section-heading">
          <span className="public-eyebrow">EVENT OPERATIONS</span>
          <h1>مدیریت ثبت‌نام مسابقات</h1>
          <p>این بخش فقط برای مدیران مجاز فعال است. انتشار و بازکردن ثبت‌نام هم‌زمان انجام می‌شود و دسترسی نهایی در سرور کنترل می‌شود.</p>
        </div>
        <EventRegistrationManager />
      </section>
    </main>
  );
}
