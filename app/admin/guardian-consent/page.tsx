"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { id: string; name: string; status: string } | null };
type Member = { id: string; full_name: string; status: string };
type MediaConsent = {
  id: string; member_id: string; scopes: string[]; signer_name: string;
  signer_role: "athlete" | "guardian"; signed_on: string; status: "active" | "revoked";
  recorded_at: string; revoked_at: string | null; evidence_url: string | null;
};
type Payload = { error?: string; members?: Member[]; consents?: MediaConsent[]; message?: string; consent_id?: string; revoked?: boolean };

const scopeLabels: Record<string, string> = {
  public_name: "نمایش نام در نتایج و خبرهای رسمی",
  event_photos: "تصاویر عمومی رویدادها",
  profile_photo: "تصویر پروفایل ورزشکار",
  honors: "افتخارات و سوابق ورزشی",
};

export default function GuardianConsentPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [consents, setConsents] = useState<MediaConsent[]>([]);
  const [memberId, setMemberId] = useState("");
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState<"athlete" | "guardian">("guardian");
  const [signedOn, setSignedOn] = useState(new Date().toISOString().slice(0, 10));
  const [scopes, setScopes] = useState<string[]>(["public_name", "event_photos", "profile_photo", "honors"]);
  const [evidence, setEvidence] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const selected = useMemo(() => memberships.find((item) => item.tenant_id === tenantId), [memberships, tenantId]);
  const isManager = selected?.role === "owner" || selected?.role === "admin";
  const memberName = (id: string) => members.find((item) => item.id === id)?.full_name ?? "پرونده عضو";
  const dateLabel = (value: string) => new Date(value).toLocaleDateString("fa-IR");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/media-consents", {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json() as Payload;
    if (!response.ok) throw new Error(payload.error || "دریافت اطلاعات ناموفق بود.");
    setMembers(payload.members ?? []);
    setConsents(payload.consents ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        if (!rows.length) { setMessage("حساب شما به سازمان فعالی متصل نیست."); return; }
        let preferred = "";
        try { preferred = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id) ?? ""; } catch {}
        const initial = rows.find((row) => row.tenant_id === preferred) ?? (rows.length === 1 ? rows[0] : null);
        if (initial) setTenantId(initial.tenant_id);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    void load(tenantId).catch((error) => setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."));
  }, [tenantId, load]);

  function toggleScope(scope: string) {
    setScopes((current) => current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope]);
  }

  async function saveConsent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !memberId || !signerName.trim() || !evidence || scopes.length === 0) return;
    setBusy(true); setMessage("");
    try {
      const form = new FormData();
      form.set("member_id", memberId);
      form.set("signer_name", signerName.trim());
      form.set("signer_role", signerRole);
      form.set("signed_on", signedOn);
      form.set("scopes", JSON.stringify(scopes));
      form.set("evidence", evidence);
      const response = await fetch("/api/sports/media-consents", {
        method: "POST", headers: { "x-tenant-id": tenantId }, body: form,
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "ثبت مجوز ناموفق بود.");
      setMessage(payload.message || "مجوز رسانه‌ای ثبت شد.");
      setMemberId(""); setSignerName(""); setEvidence(null);
      setScopes(["public_name", "event_photos", "profile_photo", "honors"]);
      await load(tenantId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت مجوز ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function revokeConsent(consentId: string) {
    if (!tenantId || busy) return;
    if (!window.confirm("مجوز لغو شود؟ انتشارهای وابسته به آن متوقف می‌شوند و مدرک خصوصی برای سابقه نگهداری می‌شود.")) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sports/media-consents", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ action: "revoke", consent_id: consentId }),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "لغو مجوز ناموفق بود.");
      setMessage("مجوز لغو شد؛ انتشار تصویر پروفایل وابسته نیز متوقف شد.");
      await load(tenantId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "لغو مجوز ناموفق بود.");
    } finally { setBusy(false); }
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="page-header">
          <div><span className="eyebrow">MEDIA PERMISSIONS</span><h1>مدیریت مجوز انتشار رسانه‌ای ورزشکاران</h1>
            <p>ثبت یک‌باره فرم امضاشده، تعیین دامنه مجوز و نگهداری امن مدرک برای همه رشته‌ها.</p></div>
          <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
        </header>

        {memberships.length > 1 && <section className="content-panel">
          <label className="field"><span>سازمان فعال</span>
            <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
              <option value="">انتخاب سازمان</option>
              {memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}
            </select>
          </label>
        </section>}

        {!isManager && tenantId && <div className="notice" role="status">این بخش فقط برای مالک یا مدیر سازمان قابل استفاده است.</div>}

        {isManager && <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">ONE-TIME SIGNED FORM</span><h2>ثبت فرم رضایت امضاشده</h2></div></div>
            <p className="module-note">فرم کاغذی یا دیجیتال امضاشده را بارگذاری کنید. برای افراد زیر ۱۸ سال یا با سن نامشخص، امضای سرپرست لازم است؛ برای بزرگسالان، امضای خود ورزشکار. سامانه فقط با وجود مدرک و دامنه مجاز، انتشار را فعال می‌کند.</p>
            <form className="form-grid" onSubmit={saveConsent}>
              <label className="field field-wide"><span>پرونده مرجع ورزشکار</span>
                <select required value={memberId} onChange={(event) => setMemberId(event.target.value)}>
                  <option value="">انتخاب ورزشکار از بانک مرجع</option>
                  {members.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}
                </select>
              </label>
              <label className="field"><span>نام امضاکننده</span><input required minLength={2} maxLength={150} value={signerName} onChange={(event) => setSignerName(event.target.value)} /></label>
              <label className="field"><span>امضاکننده</span>
                <select value={signerRole} onChange={(event) => setSignerRole(event.target.value as "athlete" | "guardian")}>
                  <option value="guardian">سرپرست قانونی</option><option value="athlete">خود ورزشکار</option>
                </select>
              </label>
              <label className="field"><span>تاریخ امضای فرم</span><input type="date" required max={new Date().toISOString().slice(0, 10)} value={signedOn} onChange={(event) => setSignedOn(event.target.value)} /></label>
              <fieldset className="field field-wide"><legend>دامنه مجوز (فقط موارد انتخاب‌شده)</legend>
                {Object.entries(scopeLabels).map(([scope, label]) => <label key={scope} className="checkbox-field">
                  <input type="checkbox" checked={scopes.includes(scope)} onChange={() => toggleScope(scope)} /> {label}
                </label>)}
              </fieldset>
              <label className="field field-wide"><span>مدرک امضاشده (PDF، JPG یا PNG؛ حداکثر ۸ مگابایت)</span>
                <input required type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setEvidence(event.target.files?.[0] ?? null)} />
              </label>
              <div className="form-actions"><button className="button button-primary" disabled={busy || !memberId || !signerName.trim() || !evidence || scopes.length === 0}>{busy ? "در حال ثبت…" : "ثبت مجوز و نگهداری مدرک"}</button></div>
            </form>
          </section>

          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">CONSENT REGISTER</span><h2>سوابق مجوزها</h2></div><span className="status-chip">{consents.length.toLocaleString("fa-IR")} سابقه</span></div>
            <div className="record-list">
              {consents.length ? consents.map((item) => <article className="record-row" key={item.id}>
                <div><strong>{memberName(item.member_id)}</strong>
                  <small>{item.scopes.map((scope) => scopeLabels[scope] ?? scope).join("، ")}</small>
                  <small>امضاکننده: {item.signer_name} · {item.signer_role === "guardian" ? "سرپرست" : "ورزشکار"} · تاریخ امضا: {dateLabel(item.signed_on)}</small>
                  <small>ثبت در سامانه: {dateLabel(item.recorded_at)} · {item.status === "active" ? "معتبر" : "لغوشده"}</small>
                  {item.evidence_url && <a href={item.evidence_url} target="_blank" rel="noreferrer">مشاهده مدرک خصوصی (پیوند موقت)</a>}
                </div>
                {item.status === "active" && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void revokeConsent(item.id)}>لغو مجوز</button>}
              </article>) : <p className="empty-cell">هنوز مجوز رسانه‌ای ثبت نشده است.</p>}
            </div>
          </section>
        </>}

        {message && <div className="notice" role="status" aria-live="polite">{message}</div>}
        <footer className="page-footer"><span>METATYA SPORTS MANAGEMENT OS</span><span>مدرک خصوصی · دامنه مشخص · امکان لغو</span></footer>
      </div>
    </main>
  );
}
