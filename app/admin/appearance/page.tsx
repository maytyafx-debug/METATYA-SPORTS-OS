"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type Appearance = { background_color: string; background_image_path: string | null; background_overlay: number };
type Payload = { error?: string; appearance?: Appearance };

const presets = [
  { label: "سرمه‌ای رسمی", value: "#0B1730" },
  { label: "آبی تیره", value: "#142642" },
  { label: "خاکستری روشن", value: "#E8EBF0" },
  { label: "کرم روشن", value: "#F2EBDD" },
  { label: "سفید", value: "#FFFFFF" },
];

function readableTextColor(color: string) {
  const hex = color.replace("#", "");
  const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.48 ? "#17233b" : "#f7f8fb";
}

export default function AppearanceSettingsPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [appearance, setAppearance] = useState<Appearance>({ background_color: "#0B1730", background_image_path: null, background_overlay: 42 });
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const loadAppearance = useCallback(async () => {
    if (!tenantId) return;
    const response = await fetch("/api/sports/appearance", { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
    const data = await response.json() as Payload;
    if (!response.ok || !data.appearance) throw new Error(data.error || "خواندن تنظیمات ظاهر ناموفق بود.");
    setAppearance(data.appearance);
    if (data.appearance.background_image_path) {
      setImageUrl(supabase.storage.from("sports-public-appearance").getPublicUrl(data.appearance.background_image_path).data.publicUrl);
    } else {
      setImageUrl(null);
    }
  }, [tenantId, supabase]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign("/login?next=%2Fadmin%2Fappearance"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = ((data ?? []) as unknown as Membership[]).filter((row) => row.role === "owner" || row.role === "admin");
        if (active) {
          setMemberships(rows);
          if (rows.length === 1) setTenantId(rows[0].tenant_id);
          if (!rows.length) setMessage("فقط مالک یا مدیر سازمان می‌تواند ظاهر سایت را تغییر دهد.");
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    if (!tenantId || !selected) return;
    let active = true;
    void loadAppearance().then(() => { if (active) setMessage(""); }).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "بارگذاری تنظیمات ناموفق بود.");
    });
    return () => { active = false; };
  }, [tenantId, selected, loadAppearance]);

  async function uploadBackground(file: File | undefined) {
    if (!file || !tenantId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
      setMessage("فقط تصویر JPG، PNG یا WebP تا حجم ۴ مگابایت مجاز است.");
      return;
    }
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const path = tenantId + "/" + crypto.randomUUID() + "." + extension;
    setBusy(true);
    setMessage("در حال بارگذاری تصویر…");
    const { error } = await supabase.storage.from("sports-public-appearance").upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type,
    });
    setBusy(false);
    if (error) { setMessage("بارگذاری تصویر ناموفق بود: " + error.message); return; }
    setAppearance((current) => ({ ...current, background_image_path: path }));
    setImageUrl(supabase.storage.from("sports-public-appearance").getPublicUrl(path).data.publicUrl);
    setMessage("تصویر بارگذاری شد؛ برای اعمال عمومی، تنظیمات را ذخیره کنید.");
  }

  async function saveAppearance() {
    if (!tenantId) return;
    setBusy(true);
    setMessage("در حال ذخیره تنظیمات…");
    try {
      const response = await fetch("/api/sports/appearance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify(appearance),
      });
      const data = await response.json() as Payload;
      if (!response.ok || !data.appearance) throw new Error(data.error || "ذخیره تنظیمات ناموفق بود.");
      setAppearance(data.appearance);
      setMessage("تنظیمات ظاهر سایت ذخیره شد و پس از بارگذاری مجدد برای بازدیدکنندگان نمایش داده می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ذخیره تنظیمات ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  function resetAppearance() {
    setAppearance({ background_color: "#0B1730", background_image_path: null, background_overlay: 42 });
    setImageUrl(null);
    setMessage("حالت پیش‌فرض انتخاب شد؛ برای اعمال آن ذخیره را بزنید.");
  }

  const previewStyle = {
    backgroundColor: appearance.background_color,
    backgroundImage: imageUrl ? `linear-gradient(rgba(5,13,30,${appearance.background_overlay / 100}),rgba(5,13,30,${appearance.background_overlay / 100})),url("${imageUrl}")` : "none",
    color: imageUrl ? "#f7f8fb" : readableTextColor(appearance.background_color),
  } as React.CSSProperties;

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;

  return <main className="inquiry-admin appearance-admin" dir="rtl">
    <header className="inquiry-admin-header">
      <div><Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link><h1>تنظیمات ظاهری و هویت بصری</h1><p>پس‌زمینه عمومی سایت را تغییر دهید؛ اطلاعات، فرم‌ها و پرونده‌های ورزشی تغییری نمی‌کنند.</p></div>
      <div className="public-portal-admin-actions"><Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link><Link className="button button-quiet" href="/portal">مشاهده سایت</Link></div>
    </header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
    {selected && <section className="appearance-panel">
      <div className="section-heading"><div><span className="eyebrow">PUBLIC WEBSITE THEME</span><h2>پس‌زمینه سایت</h2></div><span className="status-chip">قابل مشاهده برای همه بازدیدکنندگان</span></div>
      <div className="appearance-presets">{presets.map((preset) => <button key={preset.value} type="button" className={appearance.background_color.toUpperCase() === preset.value ? "appearance-swatch selected" : "appearance-swatch"} style={{ backgroundColor: preset.value }} onClick={() => setAppearance((current) => ({ ...current, background_color: preset.value }))} aria-label={preset.label} aria-pressed={appearance.background_color.toUpperCase() === preset.value}><span>{preset.label}</span></button>)}</div>
      <label className="field appearance-color"><span>انتخاب رنگ دلخواه</span><input type="color" value={appearance.background_color} onChange={(event) => setAppearance((current) => ({ ...current, background_color: event.target.value.toUpperCase() }))} /></label>
      <label className="field appearance-upload"><span>بارگذاری تصویر پس‌زمینه (JPG، PNG یا WebP؛ حداکثر ۴ مگابایت)</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => void uploadBackground(event.target.files?.[0])} /></label>
      {imageUrl && <button type="button" className="button button-quiet" disabled={busy} onClick={() => { setAppearance((current) => ({ ...current, background_image_path: null })); setImageUrl(null); }}>حذف تصویر از طرح (فایل ذخیره‌شده حذف نمی‌شود)</button>}
      <label className="field appearance-overlay"><span>تیرگی روی تصویر: {appearance.background_overlay.toLocaleString("fa-IR")}٪</span><input type="range" min="35" max="90" step="5" value={appearance.background_overlay} onChange={(event) => setAppearance((current) => ({ ...current, background_overlay: Number(event.target.value) }))} /></label>
      <div className="appearance-preview" style={previewStyle}><span>پیش‌نمایش زنده</span><strong>هیئت تیراندازی استان ایلام</strong><small>ورزش، نشاط، افتخار</small></div>
      <div className="appearance-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void saveAppearance()}>ذخیره و اعمال برای همه</button><button type="button" className="button button-quiet" disabled={busy} onClick={resetAppearance}>بازگشت به ظاهر پیش‌فرض</button></div>
      <p className="module-note">تنظیمات فقط برای سازمان انتخاب‌شده ذخیره می‌شود. بارگذاری تصویر در مخزن عمومی اختصاصی انجام می‌شود؛ دسترسی بارگذاری فقط برای مالک یا مدیر همان سازمان است.</p>
    </section>}
    {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
  </main>;
}
