"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: requestError } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (requestError) {
        setError("ارسال درخواست بازیابی انجام نشد. تنظیمات نشانی بازگشت و سرویس ایمیل را بررسی کنید.");
        return;
      }
      setMessage("اگر این ایمیل در سامانه ثبت شده باشد، لینک بازیابی برای آن ارسال می‌شود. صندوق ورودی و پوشه هرزنامه را بررسی کنید.");
    } catch {
      setError("ارتباط با سرویس بازیابی برقرار نشد. کمی بعد دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-wrap">
      <section className="panel auth-card">
        <h1 className="page-heading">بازیابی رمز عبور</h1>
        <p className="muted">ایمیل حساب خود را وارد کنید تا لینک امن بازیابی ارسال شود.</p>
        <form className="grid" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">ایمیل حساب</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <button className="btn" disabled={busy}>{busy ? "در حال ارسال..." : "ارسال لینک بازیابی"}</button>
        </form>
        {message && <p className="status success" role="status">{message}</p>}
        {error && <p className="status error" role="alert">{error}</p>}
        <div className="auth-links"><Link href="/login">بازگشت به ورود</Link></div>
      </section>
    </main>
  );
}
