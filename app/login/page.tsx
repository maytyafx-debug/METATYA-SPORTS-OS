"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeDestination(value: string | null): string {
  if (value === "/portal/account" || value === "/portal/athlete") return value;
  return "/admin";
}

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
    <main className="auth-wrap">
      <section className="panel auth-card">
        <h1 className="page-heading">ورود به پنل METATYA Sports OS</h1>
        <p className="muted">برای مدیریت سامانه با حساب مجاز خود وارد شوید.</p>
        <p className="muted"><Link href="/">بازگشت به سایت عمومی</Link></p>
        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">ایمیل</label>
            <input id="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" dir="ltr" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">رمز عبور</label>
            <input id="password" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? "در حال ورود..." : "ورود به پنل مدیریت"}</button>
        </form>
        {message && <p className="status error" role="alert">{message}</p>}
      </section>
    </main>
  );
}
