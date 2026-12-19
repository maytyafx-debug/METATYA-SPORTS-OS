"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants: { name: string; slug: string } | null;
};
type Inquiry = {
  id: string;
  applicant_name: string;
  sport_type: string;
  city: string;
  contact_phone: string;
  is_minor: boolean;
  guardian_name: string | null;
  guardian_phone: string | null;
  status: "pending" | "under_review" | "needs_info" | "approved" | "rejected" | "closed";
  review_note: string | null;
  created_member_id: string | null;
  created_member_status: "inactive" | "active" | "suspended" | null;
  identity_review_status: "not_started" | "pending" | "verified" | "needs_info" | "rejected" | null;
  membership_activated_at: string | null;
  created_at: string;
};

const statusLabels: Record<Inquiry["status"], string> = {
  pending: "در انتظار بررسی",
  under_review: "در حال بررسی",
  needs_info: "نیازمند تکمیل اطلاعات",
  approved: "تأیید اولیه · پرونده ایجاد شد",
  rejected: "رد درخواست",
  closed: "بسته‌شده",
};

export default function PublicInquiryManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");

  const loadInquiries = useCallback(async (activeTenant: string) => {
    if (!activeTenant) return;
    const response = await fetch("/api/sports/public-inquiries", {
      headers: { "x-tenant-id": activeTenant },
      cache: "no-store",
    });
    const payload = await response.json() as { inquiries?: Inquiry[]; error?: string };
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error(payload.error || "دریافت درخواست‌ها ناموفق بود.");
    setInquiries(payload.inquiries ?? []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,slug,status)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        const manageable = rows.filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");
        if (manageable.length === 1) setTenantId(manageable[0].tenant_id);
        else if (manageable.length === 0) setMessage("برای بررسی درخواست‌ها به نقش مدیر یا مالک سازمان نیاز دارید.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setInquiries([]);
    setNotes({});
    if (!tenantId) return;
    let active = true;
    setLoading(true);
    void loadInquiries(tenantId)
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, loadInquiries]);

  async function reviewIdentityAndActivate(inquiry: Inquiry) {
    if (!inquiry.created_member_id || inquiry.status !== "approved" || inquiry.created_member_status !== "inactive") return;
    const note = window.prompt("پس از بررسی مدارک هویتی و رضایت سرپرست، دلیل تأیید را ثبت کنید:");
    if (note === null) return;
    if (note.trim().length < 5) {
      setMessage("برای ثبت تصمیم هویتی، توضیح حداقل ۵ نویسه‌ای لازم است.");
      return;
    }
    setBusyId(inquiry.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({
          id: inquiry.created_member_id,
          action: "identity_review",
          review_status: "verified",
          note: note.trim(),
          activate: true,
        }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string; identity_review?: { status?: string; activated?: boolean } };
      if (!response.ok) throw new Error(payload.error || "تأیید هویت و فعال‌سازی انجام نشد.");
      await loadInquiries(tenantId);
      setMessage(payload.identity_review?.activated
        ? "بررسی هویت ثبت و عضویت از مسیر امن فعال شد."
        : "تصمیم بررسی هویت ثبت شد؛ وضعیت عضویت را دوباره بررسی کنید.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بررسی هویت و فعال‌سازی ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  async function updateStatus(inquiry: Inquiry, status: Inquiry["status"]) {
    setBusyId(inquiry.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/public-inquiries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: inquiry.id, status, note: notes[inquiry.id] ?? inquiry.review_note ?? "" }),
      });
      const payload = await response.json() as { error?: string; decision?: { member_id?: string | null; idempotent?: boolean } };
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انجام نشد.");
      await loadInquiries(tenantId);
      setMessage(status === "approved"
        ? payload.decision?.member_id
          ? "درخواست تأیید شد و پرونده عضو ایجاد شد. پرونده تا تکمیل فرایند عضویت و اتصال امن حساب، غیرفعال باقی می‌ماند."
          : "درخواست تأیید شد."
        : "تصمیم مدیر ثبت و در سابقه بررسی نگهداری شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  const manageable = memberships.filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");

  return (
    <main className="inquiry-admin" dir="rtl">
      <header className="inquiry-admin-header">
        <div><span className="eyebrow">PUBLIC SERVICE WORKFLOW</span><h1>بررسی درخواست‌های عضویت عمومی</h1><p>تصمیم‌ها ثبت سابقه می‌شوند. تأیید اولیه فقط پرونده پایه و غیرفعال می‌سازد؛ عضویت فعال یا اتصال حساب بدون تکمیل بررسی هویت انجام نمی‌شود.</p></div>
        <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
      </header>
      {manageable.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(e) => setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{manageable.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>}
      {message && <div className="notice" role="status">{message}</div>}
      {!tenantId && manageable.length > 1 && <div className="notice">برای مشاهده درخواست‌ها یک سازمان را انتخاب کنید.</div>}
      {loading ? <div className="loading-card">در حال دریافت درخواست‌ها…</div> : tenantId ? (
        <section className="inquiry-list">
          <div className="inquiry-list-heading"><div><span className="eyebrow">REVIEW QUEUE</span><h2>صف بررسی</h2></div><span className="status-chip">{inquiries.length.toLocaleString("fa-IR")} درخواست</span></div>
          {inquiries.length === 0 ? <p className="empty-cell">درخواستی برای این سازمان ثبت نشده است.</p> : inquiries.map((item) => {
            const isTerminal = item.status === "closed" || item.status === "rejected";
            const isApproved = item.status === "approved";
            return (
              <article className="inquiry-card" key={item.id}>
                <div className="inquiry-card-main">
                  <div className="inquiry-card-title"><strong>{item.applicant_name}</strong><span className="status-chip">{statusLabels[item.status]}</span></div>
                  <div className="inquiry-meta"><span>{item.sport_type}</span><span>{item.city}</span><span>{new Date(item.created_at).toLocaleDateString("fa-IR")}</span></div>
                  <div className="inquiry-contact"><a href={`tel:${item.contact_phone}`}>{item.contact_phone}</a>{item.is_minor && <span>متقاضی زیر ۱۸ سال · سرپرست: {item.guardian_name} · {item.guardian_phone}</span>}</div>
                  {item.created_member_id && <p className="module-note">شناسه پرونده ایجادشده: <code>{item.created_member_id}</code> · وضعیت عضویت: {item.created_member_status === "active" ? "فعال" : item.created_member_status === "suspended" ? "تعلیق‌شده" : "غیرفعال"} · بررسی هویت: {item.identity_review_status === "verified" ? "تأییدشده" : item.identity_review_status === "rejected" ? "ردشده" : item.identity_review_status === "needs_info" ? "نیازمند تکمیل" : "در انتظار بررسی"}</p>}
                  {item.review_note && <p className="module-note">آخرین توضیح مدیر: {item.review_note}</p>}
                  {!isTerminal && !isApproved && <label className="field"><span>یادداشت تصمیم / اطلاعات موردنیاز (اختیاری)</span><textarea rows={2} maxLength={1000} value={notes[item.id] ?? item.review_note ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /></label>}
                </div>
                <div className="inquiry-actions">
                  {!isTerminal && !isApproved && <>
                    <button className="button button-quiet" disabled={busyId === item.id} onClick={() => void updateStatus(item, "under_review")}>در حال بررسی</button>
                    <button className="button button-quiet" disabled={busyId === item.id} onClick={() => void updateStatus(item, "needs_info")}>نیازمند اطلاعات</button>
                    <button className="button button-primary" disabled={busyId === item.id} onClick={() => void updateStatus(item, "approved")}>تأیید و ایجاد پرونده</button>
                    <button className="button button-quiet" disabled={busyId === item.id} onClick={() => void updateStatus(item, "rejected")}>رد درخواست</button>
                    <button className="button button-quiet" disabled={busyId === item.id} onClick={() => void updateStatus(item, "closed")}>بستن</button>
                  </>}
                  {isApproved && item.created_member_id && item.created_member_status === "inactive" && <button className="button button-primary" disabled={busyId === item.id} onClick={() => void reviewIdentityAndActivate(item)}>{busyId === item.id ? "در حال ثبت تصمیم…" : "تأیید هویت و فعال‌سازی"}</button>}
                  {isApproved && item.created_member_status === "active" && <Link className="button button-primary" href="/member-access">ارسال دعوت‌نامه و اتصال حساب</Link>}
                  {isApproved && <button className="button button-quiet" disabled={busyId === item.id} onClick={() => void updateStatus(item, "closed")}>بستن درخواست</button>}
                </div>
              </article>
            );
          })}
        </section>
      ) : null}
    </main>
  );
}
