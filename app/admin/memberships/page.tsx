"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type TenantMembership = {
  tenant_id: string;
  role: string;
  sports_tenants: { name: string; status: string } | null;
};
type Membership = {
  id: string;
  user_id: string;
  role: string;
  status: string;
  created_at: string;
};
type Audit = {
  id: string;
  target_user_id: string;
  actor_user_id: string | null;
  action: string;
  old_role: string;
  new_role: string;
  old_status: string;
  new_status: string;
  created_at: string;
};
type Payload = { error?: string; memberships?: Membership[]; audit?: Audit[]; membership?: Membership };

const roleOptions = [
  ["admin", "مدیر سازمان"],
  ["referee", "داور"],
  ["coach", "مربی"],
  ["staff", "کارمند"],
  ["member", "عضو"],
] as const;

export default function MembershipManagementPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (id: string) => {
    const response = await fetch("/api/sports/memberships", {
      headers: { "x-tenant-id": id },
      cache: "no-store",
    });
    const payload = (await response.json()) as Payload;
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    if (!response.ok) throw new Error(payload.error || "دریافت اطلاعات ناموفق بود.");
    const rows = payload.memberships ?? [];
    setMemberships(rows);
    setAudit(payload.audit ?? []);
    setRoles(Object.fromEntries(rows.map((row) => [row.id, row.role])));
  }, [router]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id)
          .eq("role", "owner")
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const owners = (data ?? []) as unknown as TenantMembership[];
        if (!owners.length) throw new Error("این بخش فقط برای مالک فعال سازمان در دسترس است.");
        const lastTenant = window.localStorage.getItem("metatya:sports-os:last-tenant:" + user.id) ?? "";
        const selected = owners.find((item) => item.tenant_id === lastTenant) ?? owners[0];
        if (!active) return;
        setTenantId(selected.tenant_id);
        setTenantName(selected.sports_tenants?.name ?? "سازمان فعال");
        await load(selected.tenant_id);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [load, router]);

  async function save(row: Membership, status?: "active" | "suspended") {
    setBusyId(row.id);
    setMessage("");
    try {
      const response = await fetch("/api/sports/memberships", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ membership_id: row.id, ...(status ? { status } : { role: roles[row.id] }) }),
      });
      const payload = (await response.json()) as Payload;
      if (!response.ok) throw new Error(payload.error || "ذخیره تغییرات ناموفق بود.");
      await load(tenantId);
      setMessage("تغییر دسترسی ذخیره و در سابقه مدیریتی ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ذخیره تغییرات ناموفق بود.");
    } finally {
      setBusyId("");
    }
  }

  if (loading) return <main className="loading-screen"><div className="loading-card">در حال دریافت دسترسی‌های سازمان…</div></main>;

  return (
    <main className="content-area" style={{ minHeight: "100vh", maxWidth: 1100, margin: "0 auto", padding: 24, direction: "rtl" }}>
      <header className="section-heading">
        <div>
          <span className="eyebrow">ORGANIZATION ACCESS CONTROL</span>
          <h1>مدیریت اعضا و دسترسی‌ها</h1>
          <p>سازمان فعال: <strong>{tenantName}</strong></p>
        </div>
        <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
      </header>
      <p className="module-note">این بخش فقط برای مالک سازمان فعال است. واگذاری مالکیت، تغییر حساب مالک و حذف عضویت در این نسخه انجام نمی‌شود.</p>
      {message && <p className="notice" role="status">{message}</p>}
      <section className="content-panel">
        <div className="section-heading"><div><span className="eyebrow">TENANT MEMBERS</span><h2>اعضای سازمان ({memberships.length})</h2></div><button className="button button-quiet" onClick={() => void load(tenantId)}>تازه‌سازی</button></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>شناسه حساب</th><th>نقش فعلی</th><th>تغییر نقش</th><th>وضعیت</th><th>عملیات</th></tr></thead>
            <tbody>
              {memberships.map((row) => {
                const protectedRow = row.role === "owner" || row.user_id === "";
                return <tr key={row.id}>
                  <td dir="ltr"><code>{row.user_id}</code></td>
                  <td>{roleOptions.find(([value]) => value === row.role)?.[1] ?? row.role}</td>
                  <td>
                    {row.role === "owner" ? "مالک (محافظت‌شده)" : (
                      <select value={roles[row.id] ?? row.role} onChange={(event) => setRoles((current) => ({ ...current, [row.id]: event.target.value }))}>
                        {roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    )}
                  </td>
                  <td>{row.status === "active" ? "فعال" : row.status === "suspended" ? "معلق" : row.status === "invited" ? "دعوت‌شده" : row.status}</td>
                  <td>
                    {row.role !== "owner" && row.status !== "invited" && row.status !== "revoked" ? (
                      <div className="table-actions">
                        <button className="button button-primary" disabled={busyId === row.id || roles[row.id] === row.role} onClick={() => void save(row)}>ذخیره نقش</button>
                        <button className="button button-quiet" disabled={busyId === row.id} onClick={() => void save(row, row.status === "suspended" ? "active" : "suspended")}>{row.status === "suspended" ? "فعال‌سازی" : "تعلیق"}</button>
                      </div>
                    ) : <span className="table-status">بدون عملیات</span>}
                  </td>
                </tr>;
              })}
              {!memberships.length && <tr><td colSpan={5} className="empty-cell">عضوی برای نمایش وجود ندارد.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="content-panel">
        <div className="section-heading"><div><span className="eyebrow">ACCESS AUDIT</span><h2>سابقه تغییر دسترسی‌ها</h2></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>زمان</th><th>شناسه حساب هدف</th><th>اقدام</th><th>تغییر نقش</th><th>تغییر وضعیت</th></tr></thead>
            <tbody>
              {audit.map((item) => <tr key={item.id}>
                <td>{new Date(item.created_at).toLocaleString("fa-IR")}</td>
                <td dir="ltr"><code>{item.target_user_id}</code></td>
                <td>{item.action === "role_changed" ? "تغییر نقش" : item.action === "suspended" ? "تعلیق" : "بازگردانی"}</td>
                <td>{item.old_role} ← {item.new_role}</td>
                <td>{item.old_status} ← {item.new_status}</td>
              </tr>)}
              {!audit.length && <tr><td colSpan={5} className="empty-cell">هنوز تغییری ثبت نشده است.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
