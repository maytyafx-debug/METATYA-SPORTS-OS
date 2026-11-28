"use client";

import "../login.css";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryReady(true);
    });
    const hasRecoveryCallback =
      new URLSearchParams(window.location.search).has("code") ||
      new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type") === "recovery";
    if (hasRecoveryCallback) {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) setRecoveryReady(true);
      }).finally(() => setChecking(false));
    } else {
      setChecking(false);
    }
    return () => subscription.unsubscribe();
  }, [supabase]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !recoveryReady) return;
    if (password.length < 8) {
      setMessage("رمز عبور جدید باید حداقل ۸ نویسه داشته باشد.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("تکرار رمز عبور با رمز جدید یکسان نیست.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage("تغییر رمز عبور انجام نشد. ممکن است لینک بازیابی منقضی شده باشد؛ درخواست تازه‌ای ثبت کنید.");
        return;
      }
      await supabase.auth.signOut({ scope: "local" });
      setDone(true);
    } catch {
      setMessage("ارتباط با سامانه برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-recovery-card">
        <Link className="login-recovery-brand" href="/login"><span>M</span> METATYA SPORT OS</Link>
        {done ? (
          <div className="login-recovery-content" role="status">
            <span className="login-recovery-icon" aria-hidden="true">✓</span>
            <h1>رمز عبور تغییر کرد</h1>
            <p>اکنون می‌توانید با رمز عبور جدید وارد سامانه شوید.</p>
            <Link className="login-recovery-submit" href="/login">ورود به سامانه</Link>
          </div>
        ) : checking ? (
          <div className="login-recovery-content"><h1>در حال بررسی لینک...</h1><p>لطفاً چند لحظه صبر کنید.</p></div>
        ) : !recoveryReady ? (
          <div className="login-recovery-content" role="alert">
            <h1>لینک بازیابی معتبر نیست</h1>
            <p>لینک ممکن است منقضی یا قبلاً استفاده شده باشد. برای دریافت لینک تازه، دوباره درخواست بازیابی ثبت کنید.</p>
            <Link className="login-recovery-submit" href="/login/forgot-password">درخواست لینک جدید</Link>
          </div>
        ) : (
          <>
            <div className="login-recovery-content">
              <span className="login-eyebrow">تنظیم رمز جدید</span>
              <h1>تغییر رمز عبور</h1>
              <p>یک رمز عبور جدید و مطمئن برای حساب خود انتخاب کنید.</p>
            </div>
            <form className="login-form" onSubmit={submit}>
              <div className="login-field">
                <label htmlFor="new-password">رمز عبور جدید</label>
                <input id="new-password" type="password" autoComplete="new-password" dir="ltr"
                  value={password} onChange={(event) => setPassword(event.target.value)} required disabled={busy} />
              </div>
              <div className="login-field">
                <label htmlFor="confirm-password">تکرار رمز عبور جدید</label>
                <input id="confirm-password" type="password" autoComplete="new-password" dir="ltr"
                  value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required disabled={busy} />
              </div>
              {message && <p className="login-error" role="alert">{message}</p>}
              <button className="login-submit" type="submit" disabled={busy || !password || !confirmPassword}>
                <span>{busy ? "در حال ذخیره..." : "ثبت رمز عبور جدید"}</span>
                <span aria-hidden="true">←</span>
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
