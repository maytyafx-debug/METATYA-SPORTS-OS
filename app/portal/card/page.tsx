"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants?: { name: string; status: string } | null };
type Member = {
  id: string;
  full_name: string;
  sport_type: string | null;
  membership_number: string | null;
  category: string | null;
  status: string;
  membership_expires_at: string | null;
};
type Payload = { linked?: boolean; member?: Member; message?: string; error?: string };

const statusLabels: Record<string, string> = {
  active: "فعال",
  inactive: "غیرفعال",
  suspended: "تعلیق‌شده",
  pending: "در انتظار بررسی",
  under_review: "در حال بررسی",
};

export default function AthleteCardPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [message, setMessage] = useState("در حال دریافت پرونده…");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (selectedTenantId: string) => {
    if (!selectedTenantId) return;
    setLoading(true);
    setMember(null);
    try {
      const response = await fetch("/api/sports/member-self-service", {
        headers: { "x-tenant-id": selectedTenantId },
        cache: "no-store",
      });
      const payload = (await response.json()) as Payload;
      if (response.status === 401) {
        window.location.assign("/login?next=%2Fportal%2Fcard");
        return;
      }
      if (!response.ok) throw new Error(payload.error || "دریافت کارت عضویت ناموفق بود.");
      if (!payload.linked || !payload.member) {
        setMessage(payload.message || "پرونده‌ای به این حساب متصل نیست.");
        return;
      }
      setMember(payload.member);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "دریافت کارت ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.assign("/login?next=%2Fportal%2Fcard");
          return;
        }
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id)
          .eq("role", "member")
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        if (!rows.length) {
          setMessage("این حساب در حال حاضر عضویت ورزشکاری فعالی در سازمانی ندارد.");
          setLoading(false);
        } else if (rows.length === 1) {
          setTenantId(rows[0].tenant_id);
        } else {
          setMessage("سازمان مربوط به کارت را انتخاب کنید.");
          setLoading(false);
        }
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
          setLoading(false);
        }
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (tenantId) void load(tenantId);
  }, [tenantId, load]);

  return (
    <main className="athlete-card-page" dir="rtl">
      <header className="card-page-header">
        <Link href="/portal/account">بازگشت به پنل ورزشکار</Link>
        <span>METATYA · ATHLETE SERVICES</span>
      </header>

      {memberships.length > 1 && (
        <label className="tenant-select">
          سازمان
          <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
            <option value="">انتخاب سازمان</option>
            {memberships.map((item) => (
              <option key={item.tenant_id} value={item.tenant_id}>
                {item.sports_tenants?.name ?? item.tenant_id}
              </option>
            ))}
          </select>
        </label>
      )}

      {loading && <p className="card-message">در حال دریافت کارت عضویت…</p>}
      {!loading && message && <p className="card-message" role="status">{message}</p>}

      {member && (
        <>
          <article className="athlete-print-card" aria-label="کارت دیجیتال عضویت ورزشکار">
            <div className="print-card-head">
              <div className="print-brand-mark">M</div>
              <div>
                <strong>METATYA SPORTS OS</strong>
                <small>ILAM PROVINCIAL SPORTS BOARD</small>
              </div>
              <span className="print-card-label">کارت عضویت ورزشکار</span>
            </div>
            <div className="print-card-body">
              <div className="print-avatar" aria-hidden="true">{member.full_name.trim().slice(0, 1) || "و"}</div>
              <div className="print-member-name">
                <small>نام و نام خانوادگی</small>
                <strong>{member.full_name}</strong>
                <span>شماره عضویت: {member.membership_number || "هنوز صادر نشده"}</span>
              </div>
              <span className={`print-status ${member.status === "active" ? "is-active" : "is-inactive"}`}>
                {statusLabels[member.status] ?? member.status}
              </span>
            </div>
            <div className="print-card-details">
              <div><small>رشته ورزشی</small><strong>{member.sport_type || "ثبت نشده"}</strong></div>
              <div><small>رده ورزشی</small><strong>{member.category || "ثبت نشده"}</strong></div>
              <div><small>اعتبار عضویت</small><strong>{member.membership_expires_at ? new Date(member.membership_expires_at + "T00:00:00").toLocaleDateString("fa-IR") : "ثبت نشده"}</strong></div>
            </div>
            <footer className="print-card-footer">
              <span>این کارت، نمایش اطلاعات پرونده متصل به حساب کاربری است.</span>
              <strong>METATYA</strong>
            </footer>
          </article>
          <p className="card-disclaimer">
            این نسخه برای مشاهده و چاپ است و به‌تنهایی جایگزین کارت رسمیِ دارای سازوکار اعتبارسنجی عمومی نیست.
            وضعیت عضویت از پرونده ثبت‌شده خوانده می‌شود و در این صفحه قابل تغییر نیست.
          </p>
          <div className="card-actions">
            <button type="button" onClick={() => window.print()}>چاپ کارت / ذخیره PDF</button>
            <button type="button" className="secondary" onClick={() => void load(tenantId)}>بازیابی دوباره اطلاعات</button>
          </div>
        </>
      )}

      <style jsx>{`
        .athlete-card-page{min-height:100vh;padding:24px;background:#07110f;color:#edf6f1;font-family:Vazirmatn,Tahoma,sans-serif}
        .card-page-header{max-width:900px;margin:0 auto 34px;display:flex;justify-content:space-between;gap:12px;color:#a8c1b2;font-size:12px}
        .card-page-header a{color:#8de8b4;text-decoration:none}
        .tenant-select{max-width:900px;margin:0 auto 22px;display:grid;gap:8px;color:#b9c9c0;font-size:12px}
        .tenant-select select{padding:10px;border:1px solid #365547;border-radius:8px;background:#10221a;color:#fff}
        .athlete-print-card{position:relative;overflow:hidden;max-width:760px;margin:35px auto 16px;padding:26px;border:1px solid #4d8769;border-radius:20px;background:linear-gradient(130deg,#173e2c,#0d241b 55%,#102d23);box-shadow:0 20px 55px #0006}
        .print-card-head,.print-card-body,.print-card-details,.print-card-footer{display:flex;align-items:center;gap:14px}
        .print-card-head{padding-bottom:22px;border-bottom:1px solid #ffffff24}
        .print-brand-mark{width:44px;height:44px;display:grid;place-items:center;border-radius:12px;background:#8ce7b4;color:#082116;font-size:25px;font-weight:900}
        .print-card-head strong,.print-card-head small{display:block}.print-card-head strong{font-size:14px;letter-spacing:.08em}.print-card-head small{margin-top:5px;color:#b1d5c0;font-size:9px;letter-spacing:.08em}
        .print-card-label{margin-right:auto;padding:7px 10px;border:1px solid #ffffff35;border-radius:20px;font-size:11px}
        .print-card-body{padding:27px 0}
        .print-avatar{width:68px;height:68px;flex:0 0 68px;display:grid;place-items:center;border-radius:50%;background:#d5f3df;color:#17452e;font-size:29px;font-weight:800}
        .print-member-name{display:grid;gap:7px;min-width:0}.print-member-name small,.print-card-details small{color:#a9c7b5;font-size:10px}.print-member-name strong{font-size:22px}.print-member-name span{color:#d3e7d9;font-size:12px}
        .print-status{margin-right:auto;padding:7px 12px;border-radius:20px;font-size:11px;white-space:nowrap}.is-active{background:#c9f4d8;color:#13512e}.is-inactive{background:#443b2b;color:#f5d9a1}
        .print-card-details{justify-content:space-between;gap:18px;padding:18px 0;border-top:1px solid #ffffff24}.print-card-details div{display:grid;gap:8px}.print-card-details strong{font-size:13px}
        .print-card-footer{justify-content:space-between;padding-top:17px;border-top:1px solid #ffffff24;color:#b8d2c1;font-size:9px}.print-card-footer strong{font-size:12px;letter-spacing:.12em}
        .card-message,.card-disclaimer{max-width:760px;margin:18px auto;color:#c3d5ca;font-size:12px;line-height:2}
        .card-actions{max-width:760px;margin:22px auto;display:flex;gap:10px;flex-wrap:wrap}
        .card-actions button{border:0;border-radius:9px;padding:12px 18px;background:#70dfa4;color:#082216;font-weight:800;cursor:pointer}
        .card-actions button.secondary{border:1px solid #476555;background:#14251e;color:#e3f0e8}
        @media(max-width:600px){.athlete-card-page{padding:16px}.athlete-print-card{padding:18px}.print-card-head{flex-wrap:wrap}.print-card-label{margin-right:0}.print-member-name strong{font-size:17px}.print-card-details{align-items:flex-start;flex-direction:column}.print-status{margin-right:0}}
        @media print{
          :global(html),:global(body){background:#fff!important;color:#111!important}
          .athlete-card-page{min-height:0;padding:0;background:#fff!important;color:#111!important}
          .card-page-header,.tenant-select,.card-message,.card-disclaimer,.card-actions{display:none!important}
          .athlete-print-card{max-width:none;margin:0;border:2px solid #28583d;border-radius:12px;box-shadow:none;background:#fff!important;color:#10271a!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}
          .print-card-head small,.print-member-name small,.print-card-details small,.print-member-name span,.print-card-footer{color:#345b43!important}
          .print-card-details,.print-card-head,.print-card-body,.print-card-footer{border-color:#9bb9a5!important}
          .print-card-label{border-color:#9bb9a5!important}
          .print-member-name strong,.print-card-details strong{color:#10271a!important}
          .is-inactive{background:#eee!important;color:#333!important}
        }
      `}</style>
    </main>
  );
}
