"use client";

import Link from "next/link";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function AcceptAthleteInvitationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("در حال تأیید دعوت‌نامه…");
  const [tenantId, setTenantId] = useState("");
  const [verified, setVerified] = useState(false);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function verifyInvitation() {
      const requestedTenantId = searchParams.get("tenant") ?? "";
      const tokenHash = searchParams.get("token_hash") ?? "";
      const type = searchParams.get("type");
      const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const fragmentType = fragment.get("type");
      if (!UUID.test(requestedTenantId)) {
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

      if (active) {
        setTenantId(requestedTenantId);
        setVerified(true);
        setRequiresPassword(Boolean(tokenHash || fragmentType === "invite"));
        setMessage(tokenHash || fragmentType === "invite" ? "ایمیل شما تأیید شد. برای تکمیل حساب، رمز عبور شخصی خود را تعیین کنید." : "وارد حساب کاربری هستید. برای پذیرش دعوت سازمانی ادامه دهید.");
      }

      // Remove one-time tokens from the address bar after verification.
      window.history.replaceState({}, document.title, "/portal/accept-invitation?tenant=" + encodeURIComponent(requestedTenantId));
    }

    void verifyInvitation().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "تأیید دعوت‌نامه ناموفق بود.");
    });
    return () => { active = false; };
  }, [searchParams]);

  async function completeInvitation(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (requiresPassword && password.length < 12) {
      setMessage("رمز عبور باید دست‌کم ۱۲ نویسه داشته باشد.");
      return;
    }
    if (requiresPassword && password !== confirmPassword) {
      setMessage("تکرار رمز عبور با رمز جدید یکسان نیست.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      if (requiresPassword) {
        const { error: passwordError } = await supabase.auth.updateUser({ password });
        if (passwordError) throw new Error("ثبت رمز عبور انجام نشد؛ دوباره تلاش کنید.");
      }

      const response = await fetch("/api/sports/tenant-users/accept", {
        method: "POST",
        headers: { "x-tenant-id": tenantId },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; role?: string };
      if (!response.ok) throw new Error(payload.error || "فعال‌سازی عضویت انجام نشد.");

      setPassword("");
      setConfirmPassword("");
      setMessage("دعوت پذیرفته شد و عضویت شما فعال است؛ در حال ورود به پنل ورزشکار…");
      router.replace(payload.role === "member" ? "/portal/account" : payload.role === "coach" || payload.role === "staff" ? "/coach-workspace" : "/admin");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تکمیل دعوت‌نامه ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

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
          {verified && requiresPassword && (
            <form className="form-grid" onSubmit={completeInvitation}>
              <label className="field field-wide">
                <span>رمز عبور جدید (حداقل ۱۲ نویسه)</span>
                <input type="password" required minLength={12} maxLength={72} autoComplete="new-password"
                  value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label className="field field-wide">
                <span>تکرار رمز عبور</span>
                <input type="password" required minLength={12} maxLength={72} autoComplete="new-password"
                  value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
              <div className="form-actions">
                <button className="button button-primary" type="submit"
                  disabled={busy || (requiresPassword && (password.length < 12 || password !== confirmPassword))}>
                  {busy ? "در حال فعال‌سازی…" : "ثبت رمز و فعال‌سازی حساب"}
                </button>
              </div>
            </form>
          )}
          {verified && !requiresPassword && <button className="button button-primary" type="button" disabled={busy} onClick={() => void completeInvitation()}>{busy ? "در حال پذیرش…" : "پذیرش دعوت سازمانی"}</button>}
          <p className="module-note">رمز عبور را خودتان تعیین کنید و آن را در اختیار دیگران قرار ندهید. اگر خطایی مشاهده کردید، برای بررسی وضعیت دعوت با مدیر سازمان تماس بگیرید.</p>
          <Link className="button button-secondary" href={requiresPassword ? "/portal/login" : "/login"}>ورود به حساب کاربری</Link>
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
