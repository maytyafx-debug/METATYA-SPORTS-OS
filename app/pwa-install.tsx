"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PwaInstall() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [helpText, setHelpText] = useState("");

  useEffect(() => {
    const isStandalone = () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    setInstalled(isStandalone());

    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      setHelpOpen(false);
    };
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const handleDisplayMode = () => setInstalled(isStandalone());

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    displayMode.addEventListener?.("change", handleDisplayMode);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Installation remains browser-managed if service-worker registration fails.
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      displayMode.removeEventListener?.("change", handleDisplayMode);
    };
  }, []);

  async function install() {
    if (installEvent) {
      try {
        await installEvent.prompt();
        const choice = await installEvent.userChoice;
        if (choice.outcome === "accepted") {
          setHelpText("درخواست نصب پذیرفته شد. پس از پایان نصب، آیکون برنامه در دستگاه نمایش داده می‌شود.");
        } else {
          setHelpText("نصب فعلاً لغو شد. هر زمان خواستی دوباره از همین گزینه اقدام کن.");
        }
      } catch {
        setHelpText("مرورگر نتوانست پنجره نصب را باز کند. از منوی مرورگر گزینه نصب یا افزودن به صفحه اصلی را انتخاب کن.");
      } finally {
        setInstallEvent(null);
        setHelpOpen(true);
      }
      return;
    }

    const ua = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(ua);
    const isAndroid = /Android/.test(ua);
    setHelpText(
      isIOS
        ? "در Safari دکمه اشتراک‌گذاری را بزن، سپس «Add to Home Screen» یا «افزودن به صفحه اصلی» را انتخاب کن."
        : isAndroid
          ? "در Chrome منوی سه‌نقطه را باز کن و «Install app» یا «Add to Home screen» را انتخاب کن. اگر گزینه را نمی‌بینی، صفحه را با Chrome باز کن."
          : "در Chrome یا Edge، از منوی مرورگر گزینه «Install page as app» یا نماد نصب کنار نوار نشانی را انتخاب کن."
    );
    setHelpOpen(true);
  }

  if (installed) return null;

  return (
    <>
      <button
        type="button"
        onClick={install}
        aria-label="راهنمای نصب اپلیکیشن هیئت تیراندازی استان ایلام"
        style={{
          position: "fixed", zIndex: 1000, left: "max(12px, env(safe-area-inset-left))",
          bottom: "max(12px, env(safe-area-inset-bottom))",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 9,
          minHeight: 46, border: "1px solid #8affc9", borderRadius: 999,
          padding: "11px 17px", background: "linear-gradient(135deg,#00f0a0,#00a96e)",
          color: "#002416", fontFamily: "inherit", fontSize: 13, fontWeight: 900,
          boxShadow: "0 8px 28px #0009", cursor: "pointer"
        }}
      >
        <span aria-hidden="true">↓</span> نصب اپلیکیشن
      </button>
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="راهنمای نصب اپلیکیشن"
          style={{
            position: "fixed", zIndex: 1001, left: 12,
            bottom: "max(68px, calc(env(safe-area-inset-bottom) + 60px))",
            width: "min(340px, calc(100vw - 24px))", padding: 18,
            border: "1px solid #00f0a0", borderRadius: 16,
            background: "#07150d", color: "#f4fff8",
            boxShadow: "0 16px 50px #000b", direction: "rtl"
          }}
        >
          <strong style={{ display: "block", marginBottom: 9 }}>نصب اپلیکیشن تیراندازی ایلام</strong>
          <p aria-live="polite" style={{ margin: "0 0 14px", color: "#c5d8cc", fontSize: 12, lineHeight: 2 }}>{helpText}</p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            style={{ border: 0, borderRadius: 9, padding: "9px 16px", minHeight: 40, background: "#00f0a0", color: "#002416", fontFamily: "inherit", fontWeight: 800, cursor: "pointer" }}
          >
            متوجه شدم
          </button>
        </div>
      )}
    </>
  );
}
