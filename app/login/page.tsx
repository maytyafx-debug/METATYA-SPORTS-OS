"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const knownMessages: Record<string, string> = {
          "Invalid login credentials": "ایمیل یا رمز عبور صحیح نیست.",
          "Email not confirmed": "ابتدا ایمیل حساب کاربری خود را تأیید کنید.",
          "Too many requests": "تعداد تلاش‌ها بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.",
        };
        setMessage(knownMessages[error.message] ?? "ورود انجام نشد. اطلاعات را بررسی کنید و دوباره تلاش کنید.");
        return;
      }

      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const next =
        requestedNext === "/portal/athlete" || requestedNext === "/portal/account"
          ? requestedNext
          : "/";

      router.replace(next);
      router.refresh();
    } catch {
      setMessage("ارتباط با سامانه برقرار نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-shell">
        <section className="login-visual" aria-label="معرفی سامانه">
          <Link className="login-brand" href="/public" aria-label="صفحه اصلی سامانه">
            <span className="login-brand-mark">M</span>
            <span>
              <strong>METATYA</strong>
              <small>SPORT OS · ILAM</small>
            </span>
          </Link>

          <div className="login-visual-copy">
            <span className="login-eyebrow"><i /> زیرساخت یکپارچه مدیریت ورزش</span>
            <h1>مدیریت هوشمند،<br /><em>آینده‌ای پویاتر</em></h1>
            <p>
              درگاه یکپارچه مدیریت و خدمات ورزشی استان ایلام؛
              برای هماهنگی بهتر، تصمیم‌گیری دقیق‌تر و توسعه ورزش.
            </p>
          </div>

          <div className="login-visual-footer">
            <span className="login-orbit" aria-hidden="true"><b>SPORT</b><strong>OS</strong></span>
            <span>یک سامانه، برای یک اکوسیستم ورزشی</span>
          </div>
          <span className="login-visual-watermark" aria-hidden="true">M</span>
        </section>

        <section className="login-form-side">
          <div className="login-form-top">
            <span className="login-mobile-brand"><b>M</b> METATYA SPORT OS</span>
            <Link href="/public" className="login-public-link">بازگشت به وب‌سایت عمومی <span aria-hidden="true">←</span></Link>
          </div>

          <div className="login-form-card">
            <div className="login-form-heading">
              <span className="login-form-icon" aria-hidden="true">↗</span>
              <span className="login-eyebrow">ورود امن به سامانه</span>
              <h2>خوش آمدید</h2>
              <p>برای ادامه، اطلاعات حساب کاربری خود را وارد کنید.</p>
            </div>

            <form className="login-form" onSubmit={submit}>
              <div className="login-field">
                <label htmlFor="login-email">ایمیل</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  placeholder="name@example.com"
                  dir="ltr"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  disabled={busy}
                />
              </div>

              <div className="login-field">
                <div className="login-label-row">
                  <label htmlFor="login-password">رمز عبور</label>
                </div>
                <div className="login-password-wrap">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="رمز عبور حساب"
                    dir="ltr"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={busy}
                  />
                  <button
                    className="login-password-toggle"
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                    aria-pressed={showPassword}
                    disabled={busy}
                  >
                    {showPassword ? "پنهان" : "نمایش"}
                  </button>
                </div>
              </div>

              {message && <p className="login-error" role="alert" aria-live="polite">{message}</p>}

              <button className="login-submit" type="submit" disabled={busy || !email.trim() || !password}>
                <span>{busy ? "در حال بررسی اطلاعات..." : "ورود به حساب کاربری"}</span>
                <span className={busy ? "login-spinner" : "login-submit-arrow"} aria-hidden="true">{busy ? "" : "←"}</span>
              </button>
            </form>

            <div className="login-security-note">
              <span aria-hidden="true">◇</span>
              اطلاعات ورود شما به‌صورت امن پردازش می‌شود.
            </div>
          </div>

          <footer className="login-form-footer">
            <span>METATYA SPORT OS</span>
            <span>سامانه مدیریت ورزشی استان ایلام</span>
          </footer>
        </section>
      </div>
    </main>
  );
}
