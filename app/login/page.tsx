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
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setMessage(
          error.message === "Invalid login credentials"
            ? "ایمیل یا رمز عبور صحیح نیست. اگر رمز را فراموش کرده‌اید، از بازیابی رمز استفاده کنید."
            : "ورود انجام نشد. تنظیمات حساب و اتصال را بررسی کنید.",
        );
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setMessage("ارتباط با سرویس ورود برقرار نشد. کمی بعد دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-wrap">
      <section className="panel auth-card">
        <h1 className="page-heading">ورود به METATYA Sports OS</h1>
        <p className="muted">با حساب کاربری مجاز خود وارد شوید.</p>
        <form className="grid" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">ایمیل</label>
            <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">رمز عبور</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          <button className="btn" disabled={busy}>{busy ? "در حال ورود..." : "ورود"}</button>
        </form>
        <div className="auth-links">
          <Link href="/forgot-password">رمز عبور را فراموش کرده‌اید؟</Link>
        </div>
        {message && <p className="status error" role="alert">{message}</p>}
      </section>
    </main>
  );
}
