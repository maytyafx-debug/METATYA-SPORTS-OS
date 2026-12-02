import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "METATYA SPORT OS | ورزش استان ایلام",
  description: "درگاه عمومی و پنل مدیریت یکپارچه ورزش استان ایلام",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="fa" dir="rtl"><body>{children}</body></html>;
}
