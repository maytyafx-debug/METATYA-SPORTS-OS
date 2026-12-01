import type { Metadata, Viewport } from "next";
import PwaRegister from "./pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "METATYA SPORT OS",
  description: "سامانه جامع مدیریت و هوشمندسازی ورزش استان ایلام",
  manifest: "/manifest.webmanifest",
  applicationName: "ورزش ایلام",
  appleWebApp: {
    capable: true,
    title: "ورزش ایلام",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [{ url: "/pwa-icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/pwa-icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#050807",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
