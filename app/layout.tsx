import type { Metadata } from "next";
import MotionEffects from "./motion-effects";
import PwaInstall from "./pwa-install";
import "./globals.css";
import "./site-glass.css";
import "./admin-glass.css";

export const metadata: Metadata = {
  title: "METATYA SPORT OS | ورزش استان ایلام",
  description: "درگاه عمومی و پنل مدیریت یکپارچه ورزش استان ایلام",
  manifest: "/manifest.webmanifest",
  applicationName: "هیئت تیراندازی استان ایلام",
  appleWebApp: {
    capable: true,
    title: "تیراندازی ایلام",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: "/icons/shooting-app.svg",
    apple: "/icons/shooting-app.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <meta name="theme-color" content="#00f0a0" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <MotionEffects />
        <PwaInstall />
      </body>
    </html>
  );
}
