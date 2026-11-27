"use client";

import "../login.css";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const redirectTo = new URL("/login/reset-password", window.location.origin).toString();
      const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) {
        setMessage("ارسال درخواست انجام نشد. کمی بعد دوباره تلاش کنید.");
        return;
      }
      setSent(true);
    } catch {
      setMessage("ارتباط با سامانه برقرار نشد. اتصال اینترنت را بررسی کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-recovery-card">
        <Link className="login-recovery-brand" href="/login"><span>M</span> METATYA SPORT OS</Link>
        {sent ? (
          <div className="login-recovery-content" role="status" aria-live="polite">
            <span className="login-recovery-icon" aria-hidden="true">✓</span>
            <h1>درخواست ثبت شد</h1>
            <p>اگر حساب کاربری فعالی با این ایمیل وجود داشته باشد، راهنمای بازیابی رمز عبور برای آن ارسال می‌شود. صندوق ورودی و پوشه هرزنامه را بررسی کنید.</p>
            <Link className="login-recovery-submit" href="/login">بازگشت به صفحه ورود</Link>
          </div>
        ) : (
          <>
            <div className="login-recovery-content">
              <span className="login-eyebrow">بازیابی دسترسی</span>
              <h1>فراموشی رمز عبور</h1>
              <p>ایمیل حساب کاربری خود را وارد کنید تا لینک امن بازیابی برایتان ارسال شود.</p>
            </div>
            <form className="login-form" onSubmit={submit}>
              <div className="login-field">
                <label htmlFor="recovery-email">ایمیل حساب کاربری</label>
                <input id="recovery-email" type="email" inputMode="email" autoComplete="email"
                  placeholder="name@example.com" dir="ltr" value={email}
                  onChange={(event) => setEmail(event.target.value)} required disabled={busy} />
              </div>
              {message && <p className="login-error" role="alert">{message}</p>}
              <button className="login-submit" type="submit" disabled={busy || !email.trim()}>
                <span>{busy ? "در حال ارسال..." : "ارسال لینک بازیابی"}</span>
                <span aria-hidden="true">←</span>
              </button>
            </form>
            <Link className="login-recovery-back" href="/login">بازگشت به ورود</Link>
          </>
        )}
      </section>
    </main>
  );
}
