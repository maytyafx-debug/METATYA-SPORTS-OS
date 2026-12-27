import Link from "next/link";
import PublicAthleteDirectory from "../directory/public-athlete-directory";
import "../directory/directory.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "دایرکتوری عمومی ورزشکاران | هیئت تیراندازی استان ایلام",
  description: "فهرست ورزشکارانی که مجوز معتبر انتشار نام ثبت کرده‌اند.",
};

export default function PublicAthleteDirectoryPage() {
  return (
    <main className="public-athlete-directory-page" dir="rtl">
      <header><Link href="/portal">بازگشت به درگاه اصلی</Link><span>هیئت تیراندازی استان ایلام</span></header>
      <PublicAthleteDirectory />
    </main>
  );
}
