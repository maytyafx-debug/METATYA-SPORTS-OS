"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PwaInstall() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpText, setHelpText] = useState("برای نصب، منوی مرورگر را باز کن و گزینه «نصب برنامه» یا «افزودن به صفحه اصلی» را انتخاب کن.");

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // The website remains usable if service-worker registration is unavailable.
      });
    }
    return () => window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  async function install() {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") setHelpText("درخواست نصب پذیرفته شد. آیکون برنامه به دستگاه اضافه می‌شود.");
      else setHelpText("نصب فعلاً انجام نشد. هر زمان خواستی از همین گزینه دوباره اقدام کن.");
      setInstallEvent(null);
      setHelpOpen(true);
      return;
    }

    const ua = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(ua);
    const isAndroid = /Android/.test(ua);
    setHelpText(
      isIOS
        ? "در Safari دکمه اشتراک‌گذاری را بزن، سپس «Add to Home Screen» یا «افزودن به صفحه اصلی» را انتخاب کن."
        : isAndroid
          ? "در Chrome منوی سه‌نقطه را باز کن و «Install app» یا «Add to Home screen» را بزن. اگر گزینه را نمی‌بینی، صفحه را با Chrome باز کن و کمی بعد دوباره امتحان کن."
          : "در Chrome یا Edge، از منوی مرورگر گزینه «Install page as app» یا نماد نصب کنار نوار نشانی را انتخاب کن."
    );
    setHelpOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        aria-label="نصب اپلیکیشن هیئت تیراندازی استان ایلام"
        style={{
          position: "fixed", zIndex: 1000, left: 16, bottom: 16,
          display: "inline-flex", alignItems: "center", gap: 9,
          border: "1px solid #8affc9", borderRadius: 999,
          padding: "12px 18px", background: "linear-gradient(135deg,#00f0a0,#00a96e)",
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
            position: "fixed", zIndex: 1001, left: 16, bottom: 76,
            width: "min(340px, calc(100vw - 32px))", padding: 18,
            border: "1px solid #00f0a0", borderRadius: 16,
            background: "#07150d", color: "#f4fff8",
            boxShadow: "0 16px 50px #000b", direction: "rtl"
          }}
        >
          <strong style={{ display: "block", marginBottom: 9 }}>نصب اپلیکیشن تیراندازی ایلام</strong>
          <p style={{ margin: "0 0 14px", color: "#c5d8cc", fontSize: 12, lineHeight: 2 }}>{helpText}</p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            style={{ border: 0, borderRadius: 9, padding: "8px 16px", background: "#00f0a0", color: "#002416", fontFamily: "inherit", fontWeight: 800, cursor: "pointer" }}
          >
            متوجه شدم
          </button>
        </div>
      )}
    </>
  );
}
