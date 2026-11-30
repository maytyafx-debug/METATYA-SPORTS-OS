"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) setMessage("لینک بازیابی معتبر نیست یا منقضی شده است. درخواست تازه‌ای ثبت کنید.");
      else if (data.session) setReady(true);
      else setMessage("برای تعیین رمز تازه، ابتدا از طریق ایمیل وارد لینک بازیابی شوید.");
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (password.length < 10) {
      setMessage("رمز تازه باید دست‌کم ۱۰ نویسه داشته باشد.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("تکرار رمز با رمز تازه یکسان نیست.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (error) {
        setMessage("تغییر رمز انجام نشد. ممکن است لینک بازیابی منقضی شده باشد.");
        return;
      }
      await createSupabaseBrowserClient().auth.signOut();
      router.replace("/login?password-updated=1");
      router.refresh();
    } catch {
      setMessage("ارتباط با سرویس تغییر رمز برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-wrap">
      <section className="panel auth-card">
        <h1 className="page-heading">تعیین رمز عبور تازه</h1>
        <p className="muted">پس از تأیید لینک بازیابی، رمز جدید خود را ثبت کنید.</p>
        {ready ? (
          <form className="grid" onSubmit={submit}>
            <div className="field">
              <label htmlFor="password">رمز تازه</label>
              <input id="password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="confirm-password">تکرار رمز تازه</label>
              <input id="confirm-password" type="password" autoComplete="new-password" minLength={10} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </div>
            <button className="btn" disabled={busy}>{busy ? "در حال ذخیره..." : "ذخیره رمز جدید"}</button>
          </form>
        ) : (
          <p className="status error" role="status">{message || "در حال بررسی لینک بازیابی..."}</p>
        )}
        {ready && message && <p className="status error" role="alert">{message}</p>}
        <div className="auth-links"><Link href="/forgot-password">درخواست لینک تازه</Link></div>
      </section>
    </main>
  );
}
