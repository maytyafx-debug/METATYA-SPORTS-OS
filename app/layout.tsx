import type { Metadata, Viewport } from "next";
import PwaInstallPrompt from "@/components/pwa-install-prompt";
import "./globals.css";
import "./portal/public-accessibility.css";

export const metadata: Metadata = {
  title: "METATYA SPORT OS",
  description: "سامانه جامع مدیریت و هوشمندسازی ورزش",
  manifest: "/manifest.webmanifest",
  applicationName: "METATYA SPORT",
  appleWebApp: {
    capable: true,
    title: "METATYA SPORT",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml", sizes: "192x192" },
      { url: "/icons/icon-512.svg", type: "image/svg+xml", sizes: "512x512" },
    ],
    apple: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#06110e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        {children}
        <PwaInstallPrompt />
      </body>
    </html>
  );
}
