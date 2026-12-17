"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; slug: string } | null };
type Renewal = {
  id: string; member_id: string; note: string | null; status: string; review_note: string | null;
  created_at: string; reviewed_at: string | null;
  member: { id: string; full_name: string; membership_number: string | null; status: string; membership_expires_at: string | null } | null;
};
const labels: Record<string, string> = {
  pending: "در انتظار بررسی", under_review: "در حال بررسی", approved: "تأیید شده",
  rejected: "رد شده", closed: "بسته شده",
};

export default function MembershipRenewalManagementPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [requests, setRequests] = useState<Renewal[]>([]);
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/membership-renewals", {
      headers: { "x-tenant-id": id }, cache: "no-store",
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "دریافت صف تمدید ناموفق بود.");
    const rows: Renewal[] = payload.requests ?? [];
    setRequests(rows);
    setExpiry(Object.fromEntries(rows.map((item) => [item.id, item.member?.membership_expires_at ?? ""])));
    setNotes(Object.fromEntries(rows.map((item) => [item.id, item.review_note ?? ""])));
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
          window.location.assign("/login");
          return;
        }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[])
          .filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (managers.length === 0) setMessage("این حساب عضویت فعال با نقش مدیر یا مالک در هیئت تیراندازی استان ایلام ندارد.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صف تمدید ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void load(tenantId).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت صف تمدید ناموفق بود.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  async function decide(item: Renewal, decision: "approved" | "rejected") {
    if (busyId) return;
    if (decision === "approved" && !expiry[item.id]) {
      setMessage("برای تأیید تمدید، تاریخ اعتبار جدید را مشخص کنید.");
      return;
    }
    setBusyId(item.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/membership-renewals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          id: item.id, decision,
          review_note: notes[item.id] ?? null,
          membership_expires_at: decision === "approved" ? expiry[item.id] : null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت تصمیم تمدید ناموفق بود.");
      await load(tenantId);
      setMessage(payload.message || "تصمیم ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت تصمیم ناموفق بود.");
    } finally { setBusyId(""); }
  }

  const pending = requests.filter((item) => item.status === "pending" || item.status === "under_review");
  return (
    <main className="admin-inquiries" dir="rtl">
      <header className="admin-inquiries-header">
        <div><span className="public-eyebrow">MEMBERSHIP OPERATIONS</span><h1>مدیریت تمدید عضویت</h1><p>بررسی درخواست‌ها، ثبت تصمیم مدیر و تعیین تاریخ اعتبار پرونده.</p></div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
      {loading ? <p>در حال دریافت درخواست‌ها…</p> : tenantId ? (
        <section className="admin-inquiry-section">
          <h2>درخواست‌های نیازمند بررسی ({pending.length})</h2>
          {pending.length === 0 ? <p>درخواست تمدیدِ در انتظار بررسی وجود ندارد.</p> : pending.map((item) => (
            <article className="admin-inquiry-card" key={item.id}>
              <div>
                <strong>{item.member?.full_name ?? "پرونده عضو"}</strong>
                <p>شماره عضویت: {item.member?.membership_number || "ثبت نشده"} · وضعیت پرونده: {item.member?.status || "نامشخص"}</p>
                <p>تاریخ درخواست: {new Date(item.created_at).toLocaleString("fa-IR")} · وضعیت: {labels[item.status] ?? item.status}</p>
                {item.note && <p>توضیح ورزشکار: {item.note}</p>}
                <p>اعتبار فعلی: {item.member?.membership_expires_at ? new Date(item.member.membership_expires_at).toLocaleDateString("fa-IR") : "تاریخ اعتبار ثبت نشده"}</p>
              </div>
              <label className="field"><span>تاریخ اعتبار جدید (برای تأیید الزامی)</span><input type="date" min={new Date().toISOString().slice(0, 10)} value={expiry[item.id] ?? ""} onChange={(event) => setExpiry((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
              <label className="field"><span>یادداشت بررسی (اختیاری)</span><textarea rows={2} maxLength={1000} value={notes[item.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
              <div className="form-actions">
                <button className="button button-primary" type="button" disabled={busyId === item.id} onClick={() => void decide(item, "approved")}>تأیید تمدید</button>
                <button className="button button-quiet" type="button" disabled={busyId === item.id} onClick={() => void decide(item, "rejected")}>رد درخواست</button>
              </div>
            </article>
          ))}
        </section>
      ) : null}
      {requests.some((item) => item.status === "approved" || item.status === "rejected") && (
        <section className="admin-inquiry-section">
          <h2>سوابق تصمیم‌ها</h2>
          {requests.filter((item) => item.status === "approved" || item.status === "rejected").map((item) => (
            <article className="admin-inquiry-card" key={item.id}>
              <strong>{item.member?.full_name ?? "پرونده عضو"} — {labels[item.status] ?? item.status}</strong>
              <p>{item.review_note || "بدون یادداشت بررسی"} · {item.reviewed_at ? new Date(item.reviewed_at).toLocaleString("fa-IR") : ""}</p>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
