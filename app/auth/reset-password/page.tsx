"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.session) {
        setMessage("لینک بازیابی معتبر نیست یا منقضی شده است. دوباره درخواست بازیابی بدهید.");
      } else {
        setReady(true);
      }
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (password.length < 8) {
      setMessage("رمز عبور باید حداقل ۸ نویسه داشته باشد.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("تکرار رمز عبور با رمز جدید یکسان نیست.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (error) throw error;
      setMessage("رمز عبور با موفقیت تغییر کرد. اکنون می‌توانید وارد شوید.");
      setTimeout(() => router.replace("/login"), 1400);
    } catch {
      setMessage("تغییر رمز انجام نشد. ممکن است لینک منقضی شده باشد؛ دوباره درخواست بازیابی بدهید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-topbar">
        <Link href="/login" className="auth-back">بازگشت به ورود <span aria-hidden="true">←</span></Link>
        <span className="auth-secure"><i /> بازیابی امن رمز عبور</span>
      </div>
      <section className="auth-layout" aria-label="تعیین رمز عبور جدید">
        <aside className="auth-showcase">
          <div className="auth-brand">
            <span className="auth-brand-mark" aria-hidden="true">M</span>
            <span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span>
          </div>
          <div className="auth-showcase-copy">
            <span className="auth-eyebrow">ACCOUNT RECOVERY</span>
            <h1>بازیابی<br /><em>دسترسی امن</em></h1>
            <p>رمز عبور جدید حساب خود را تعیین کنید.</p>
          </div>
        </aside>
        <div className="auth-form-side">
          <div className="auth-form-heading">
            <span className="auth-eyebrow">تکمیل بازیابی</span>
            <h2>تعیین رمز جدید</h2>
            <p>رمز جدید را وارد و برای تأیید دوباره تکرار کنید.</p>
          </div>
          <form className="auth-form" onSubmit={submit}>
            <div className="auth-field">
              <label htmlFor="new-password">رمز عبور جدید</label>
              <div className="auth-input-wrap">
                <span aria-hidden="true">⌑</span>
                <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
            </div>
            <div className="auth-field">
              <label htmlFor="confirm-password">تکرار رمز عبور جدید</label>
              <div className="auth-input-wrap">
                <span aria-hidden="true">⌑</span>
                <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </div>
            </div>
            {message && <p className="auth-error" role="status">{message}</p>}
            <button className="auth-submit" type="submit" disabled={!ready || busy}>
              <span>{busy ? "در حال ثبت رمز جدید..." : ready ? "ثبت رمز عبور جدید" : "در حال بررسی لینک..."}</span>
              <b aria-hidden="true">←</b>
            </button>
          </form>
        </div>
      </section>
      <footer className="auth-footer"><span>© METATYA SPORTS OS</span><span>بازیابی امن حساب کاربری</span></footer>
    </main>
  );
}
