"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function AcceptAthleteInvitationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("در حال تأیید دعوت‌نامه و فعال‌سازی عضویت…");

  useEffect(() => {
    let active = true;
    async function accept() {
      const tenantId = searchParams.get("tenant") ?? "";
      const tokenHash = searchParams.get("token_hash") ?? "";
      const type = searchParams.get("type");
      const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const fragmentType = fragment.get("type");
      if (!UUID.test(tenantId)) {
        throw new Error("شناسه سازمان در پیوند دعوت معتبر نیست.");
      }

      const supabase = createSupabaseBrowserClient();
      if (tokenHash) {
        if (type !== "invite") throw new Error("نوع پیوند دعوت معتبر نیست.");
        const { error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: "invite",
        });
        if (verifyError) throw new Error("تأیید دعوت‌نامه انجام نشد. ممکن است پیوند منقضی یا قبلاً استفاده شده باشد.");
      } else if (fragmentType && fragmentType !== "invite") {
        throw new Error("این پیوند برای پذیرش دعوت عضویت نیست.");
      }

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user?.email_confirmed_at) {
        throw new Error("تأیید ایمیل کامل نشد؛ دوباره از پیوند دعوت استفاده کنید.");
      }

      const response = await fetch("/api/sports/member-accounts/accept-invitation", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "فعال‌سازی عضویت انجام نشد.");
      if (active) {
        setMessage("دعوت پذیرفته شد. عضویت شما فعال است؛ در حال ورود به پنل ورزشکار…");
        router.replace("/portal/account");
        router.refresh();
      }
    }

    void accept().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "پذیرش دعوت‌نامه ناموفق بود.");
    });
    return () => { active = false; };
  }, [router, searchParams]);

  return (
    <main className="public-portal" dir="rtl">
      <header className="public-header">
        <Link href="/portal" className="public-brand">
          <span className="public-brand-mark">M</span>
          <span><strong>METATYA</strong><small>ATHLETE PORTAL</small></span>
        </Link>
        <Link href="/portal" className="public-admin-link">درگاه عمومی</Link>
      </header>
      <section className="public-section">
        <div className="content-panel">
          <span className="public-eyebrow">ATHLETE INVITATION</span>
          <h1>پذیرش دعوت عضویت</h1>
          <p role="status" aria-live="polite">{message}</p>
          <p className="module-note">اگر خطایی مشاهده کردید، برای بررسی وضعیت دعوت با مدیر سازمان تماس بگیرید.</p>
          <Link className="button button-secondary" href="/portal/login">ورود به پنل ورزشکار</Link>
        </div>
      </section>
    </main>
  );
}

export default function AcceptAthleteInvitationPage() {
  return (
    <Suspense fallback={
      <main className="public-portal" dir="rtl">
        <section className="public-section">
          <div className="content-panel">
            <p role="status" aria-live="polite">در حال آماده‌سازی صفحه پذیرش دعوت…</p>
          </div>
        </section>
      </main>
    }>
      <AcceptAthleteInvitationContent />
    </Suspense>
  );
}
