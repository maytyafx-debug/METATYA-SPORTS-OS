"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AthleteLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (active && !error && data.user) {
        const { data: memberships } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id")
          .eq("user_id", data.user.id).eq("role", "member").eq("status", "active");
        if (active && memberships?.length) router.replace("/portal/account");
      }
    });
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw new Error("ایمیل یا رمز عبور صحیح نیست، یا حساب هنوز فعال نشده است.");
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("نشست ورود تأیید نشد. دوباره تلاش کنید.");
      const { data: memberships, error: membershipError } = await supabase.from("sports_tenant_memberships")
        .select("tenant_id")
        .eq("user_id", user.id).eq("role", "member").eq("status", "active");
      if (membershipError || !memberships?.length) {
        await supabase.auth.signOut();
        throw new Error("این حساب به‌عنوان ورزشکار فعال ثبت نشده است. با مدیر سازمان تماس بگیرید.");
      }
      router.replace("/portal/account");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ورود انجام نشد. دوباره تلاش کنید.");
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
        <Link href="/portal" className="public-admin-link">بازگشت به درگاه عمومی</Link>
      </header>
      <section className="public-section">
        <div className="public-section-heading">
          <span className="public-eyebrow">ATHLETE SECURE SIGN IN</span>
          <h1>ورود اختصاصی ورزشکار</h1>
          <p>با ایمیل و رمز عبوری که هنگام ایجاد حساب از سوی مدیر سازمان دریافت کرده‌اید وارد شوید.</p>
        </div>
        <form className="form-grid content-panel" onSubmit={submit}>
          <label className="field field-wide">
            <span>ایمیل</span>
            <input type="email" autoComplete="username" required maxLength={254}
              value={email} onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com" />
          </label>
          <label className="field field-wide">
            <span>رمز عبور</span>
            <input type="password" autoComplete="current-password" required
              value={password} onChange={(event) => setPassword(event.target.value)}
              placeholder="رمز عبور حساب ورزشکار" />
          </label>
          {message && <p className="public-form-message field-wide" role="alert">{message}</p>}
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={busy || !email.trim() || !password}>
              {busy ? "در حال ورود…" : "ورود به پنل ورزشکار"}
            </button>
          </div>
          <p className="module-note field-wide">اگر هنوز حسابی برای شما ساخته نشده یا به پرونده ورزشی متصل نیست، با مدیر هیئت یا سازمان مربوط تماس بگیرید.</p>
        </form>
      </section>
    </main>
  );
}
