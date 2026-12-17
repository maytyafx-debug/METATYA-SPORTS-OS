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
  created_member_status?: "active" | "inactive" | "suspended" | null;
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
    const headers = { "x-tenant-id": activeTenant };
    const [response, membersResponse] = await Promise.all([
      fetch("/api/sports/public-inquiries", { headers, cache: "no-store" }),
      fetch("/api/sports/members", { headers, cache: "no-store" }),
    ]);
    const payload = await response.json() as { inquiries?: Inquiry[]; error?: string };
    const membersPayload = await membersResponse.json() as { members?: Array<{ id: string; status: string }>; error?: string };
    if (response.status === 401 || membersResponse.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error(payload.error || "دریافت درخواست‌ها ناموفق بود.");
    if (!membersResponse.ok) throw new Error(membersPayload.error || "دریافت وضعیت پرونده‌ها ناموفق بود.");
    const memberStatusById = new Map((membersPayload.members ?? []).map((member) => [member.id, member.status]));
    setInquiries((payload.inquiries ?? []).map((inquiry) => ({
      ...inquiry,
      created_member_status: inquiry.created_member_id
        ? (memberStatusById.get(inquiry.created_member_id) as Inquiry["created_member_status"] ?? null)
        : null,
    })));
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
        const manageable = rows.filter((item) => (item.role === "owner" || item.role === "admin") && item.sports_tenants?.slug === "ilam-shooting");
        setMemberships(manageable);
        if (manageable.length === 1) setTenantId(manageable[0].tenant_id);
        else if (manageable.length === 0) setMessage("این حساب عضویت فعال با نقش مدیر یا مالک در هیئت تیراندازی استان ایلام ندارد.");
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

  async function activateApprovedMember(inquiry: Inquiry) {
    if (!inquiry.created_member_id || inquiry.status !== "approved") return;
    setBusyId(inquiry.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: inquiry.created_member_id, status: "active" }),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "فعال‌سازی پرونده انجام نشد.");
      await loadInquiries(tenantId);
      setMessage("پرونده ورزشکار فعال شد. گام بعدی: ارسال دعوت‌نامه و اتصال حساب از بخش «اتصال حساب ورزشکاران».");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "فعال‌سازی پرونده ناموفق بود.");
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
      {!tenantId && manageable.length === 0 && <div className="notice">دسترسی مدیریتی فعال برای هیئت تیراندازی استان ایلام پیدا نشد.</div>}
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
                  {item.created_member_id && <p className="module-note">شناسه پرونده ایجادشده: <code>{item.created_member_id}</code> · وضعیت پرونده: {item.created_member_status === "active" ? "فعال" : item.created_member_status === "inactive" ? "غیرفعال" : item.created_member_status === "suspended" ? "تعلیق‌شده" : "نامشخص"}</p>}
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
                  {isApproved && item.created_member_id && item.created_member_status === "inactive" && <button className="button button-primary" disabled={busyId === item.id} onClick={() => void activateApprovedMember(item)}>{busyId === item.id ? "در حال فعال‌سازی…" : "فعال‌سازی پرونده ورزشکار"}</button>}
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
