"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);

    const ua = window.navigator.userAgent;
    setIsIOS(/iPhone|iPad|iPod/i.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      setShowHelp(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.error("PWA service worker registration failed:", error);
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!installEvent) {
      setShowHelp((value) => !value);
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setInstallEvent(null);
  }

  if (installed || (!installEvent && !isIOS)) return null;

  return (
    <aside dir="rtl" aria-label="نصب اپلیکیشن سامانه" style={{
      position: "fixed", zIndex: 1000, insetInline: 14, bottom: 14,
      maxWidth: 520, marginInline: "auto", padding: "12px 14px",
      border: "1px solid rgba(0,217,138,.35)", borderRadius: 16,
      background: "#071711", color: "#f5fff9",
      boxShadow: "0 12px 36px rgba(0,0,0,.32)", fontFamily: "inherit"
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <strong style={{ display: "block", fontSize: 14 }}>نصب سامانه روی دستگاه</strong>
          <span style={{ display: "block", fontSize: 12, opacity: .78, marginTop: 3 }}>
            دسترسی سریع از صفحه اصلی، بدون نیاز به جست‌وجوی سایت
          </span>
        </div>
        <button type="button" onClick={install} style={{
          border: 0, borderRadius: 10, padding: "9px 14px",
          background: "#00d98a", color: "#06110e", fontWeight: 700,
          whiteSpace: "nowrap", cursor: "pointer"
        }}>نصب وب‌اپ</button>
      </div>
      {showHelp && (
        <p role="status" style={{ fontSize: 12, lineHeight: 1.9, margin: "10px 0 0" }}>
          {isIOS
            ? "در Safari دکمه Share را بزنید و گزینه Add to Home Screen (افزودن به صفحه اصلی) را انتخاب کنید."
            : "از منوی مرورگر گزینه Install app یا Add to Home screen را انتخاب کنید. اگر این گزینه وجود ندارد، مرورگر هنوز شرایط نصب را تأیید نکرده است."}
        </p>
      )}
    </aside>
  );
}
