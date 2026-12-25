"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeDestination(value: string | null): string {
  if (value === "/portal/account" || value === "/portal/athlete" || value === "/coach-workspace") return value;
  return "/admin";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");

  async function requestPasswordRecovery() {
    if (!email.trim()) {
      setRecoveryMessage("ابتدا آدرس ایمیل حساب خود را وارد کنید.");
      return;
    }
    setRecoveryBusy(true);
    setRecoveryMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (error) throw error;
      setRecoveryMessage("اگر این ایمیل در سامانه ثبت شده باشد، لینک بازیابی برای آن ارسال می‌شود. صندوق ورودی و هرزنامه را بررسی کنید.");
    } catch {
      setRecoveryMessage("ارسال درخواست بازیابی انجام نشد. تنظیمات ایمیل یا اتصال سامانه را بررسی کنید.");
    } finally {
      setRecoveryBusy(false);
    }
  }


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({ email, password });
      if (error) {
        setMessage(error.message);
        return;
      }
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      router.replace(safeDestination(requestedNext));
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطای ورود");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-topbar">
        <Link href="/" className="auth-back">بازگشت به درگاه عمومی <span aria-hidden="true">←</span></Link>
        <span className="auth-secure"><i /> ورود امن کاربران</span>
      </div>

      <section className="auth-layout" aria-label="ورود به سامانه">
        <aside className="auth-showcase">
          <div className="auth-brand">
            <span className="auth-brand-mark" aria-hidden="true">M</span>
            <span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span>
          </div>
          <div className="auth-showcase-copy">
            <span className="auth-eyebrow">ILAM PROVINCIAL SPORTS BOARD</span>
            <h1>خدمات یکپارچه<br /><em>ورزش استان ایلام</em></h1>
            <p>یک پنل یکپارچه برای مدیریت سازمان، محتوا و خدمات ورزشی؛ با دسترسی متناسب با مسئولیت هر کاربر.</p>
          </div>
          <div className="auth-showcase-bottom">
            <span className="auth-orbit" aria-hidden="true"><i /><b /></span>
            <span><strong>SECURE ACCESS</strong><small>دسترسی کنترل‌شده · اطلاعات سازمانی</small></span>
          </div>
          <span className="auth-watermark" aria-hidden="true">METATYA</span>
        </aside>

        <div className="auth-form-side">
          <div className="auth-form-heading">
            <span className="auth-eyebrow">خوش آمدید</span>
            <h2>ورود به سامانه</h2>
            <p>پس از ورود، بر اساس نقش و دسترسی شما فضای کاری مناسب نمایش داده می‌شود.</p>
          </div>
          <form className="auth-form" onSubmit={submit}>
            <div className="auth-field">
              <label htmlFor="email">آدرس ایمیل</label>
              <div className="auth-input-wrap">
                <span aria-hidden="true">✉</span>
                <input id="email" type="email" inputMode="email" autoComplete="username" placeholder="name@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
            </div>
            <div className="auth-field">
              <label htmlFor="password">رمز عبور</label>
              <div className="auth-input-wrap">
                <span aria-hidden="true">⌑</span>
                <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="رمز عبور حساب" required value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="button" className="auth-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}>{showPassword ? "پنهان" : "نمایش"}</button>
              </div>
            </div>
            {message && <p className="auth-error" role="alert">{message}</p>}
            <div className="auth-help">
              <button type="button" className="auth-back" onClick={requestPasswordRecovery} disabled={recoveryBusy}>
                {recoveryBusy ? "در حال ارسال لینک..." : "فراموشی رمز عبور؟"}
              </button>
              {recoveryMessage && <p role="status">{recoveryMessage}</p>}
            </div>

            <button className="auth-submit" type="submit" disabled={busy}>
              <span>{busy ? "در حال بررسی اطلاعات..." : "ورود امن به سامانه"}</span>
              <b aria-hidden="true">←</b>
            </button>
          </form>
          <div className="auth-help">
            <span>ورود فقط برای کاربران دارای دسترسی مجاز امکان‌پذیر است.</span>
            <span className="auth-help-line" />
            <small>METATYA SPORTS OS <i>•</i> ILAM</small>
          </div>
        </div>
      </section>
      <footer className="auth-footer"><span>© METATYA SPORTS OS</span><span>سامانه مدیریت ورزش استان ایلام</span></footer>
    </main>
  );
}
