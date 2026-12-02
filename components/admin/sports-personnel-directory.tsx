"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type PersonnelKind = "coaches" | "referees";
type Personnel = {
  id: string;
  full_name: string;
  sport_catalogue_id: string | null;
  sport_type: string | null;
  credential_level: string | null;
  credential_number: string | null;
  category: string | null;
  notes: string | null;
  status: "active" | "inactive";
  created_at: string;
};
type Membership = {
  tenant_id: string;
  role: string;
  sports_tenants: { id: string; name: string; slug: string; status: string } | null;
};
type Payload = { error?: string; coaches?: Personnel[]; referees?: Personnel[] };

const TITLES: Record<PersonnelKind, { title: string; singular: string; eyebrow: string }> = {
  coaches: { title: "بانک اطلاعات مربیان", singular: "مربی", eyebrow: "COACH DIRECTORY" },
  referees: { title: "بانک اطلاعات داوران", singular: "داور", eyebrow: "REFEREE DIRECTORY" },
};

export default function SportsPersonnelDirectory({ kind }: { kind: PersonnelKind }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [rows, setRows] = useState<Personnel[]>([]);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [fullName, setFullName] = useState("");
  const [sportType, setSportType] = useState("");
  const [sportCatalogueId, setSportCatalogueId] = useState("");
  const [credentialLevel, setCredentialLevel] = useState("");
  const [credentialNumber, setCredentialNumber] = useState("");
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");

  const selected = useMemo(
    () => memberships.find((item) => item.tenant_id === tenantId),
    [memberships, tenantId],
  );
  const canRead = selected?.role === "owner" || selected?.role === "admin" || selected?.role === "staff";
  const canEdit = canRead;
  const canArchive = selected?.role === "owner" || selected?.role === "admin";
  const labels = TITLES[kind];

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/login?next=%2Fadmin");
          return;
        }
        const { data, error } = await supabase
          .from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(id,name,slug,status)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .eq("sports_tenants.status", "active");
        if (error) throw error;
        const rows = (data ?? []) as unknown as Membership[];
        if (!active) return;
        setMemberships(rows);
        if (rows.length === 1) setTenantId(rows[0].tenant_id);
        if (rows.length === 0) setMessage("حساب شما به سازمان فعالی متصل نیست.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "بررسی دسترسی ناموفق بود.");
      } finally {
        if (active) setReady(true);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (selected && !canRead) router.replace("/admin");
  }, [selected, canRead, router]);

  const loadRows = useCallback(async () => {
    if (!tenantId || !canRead) return;
    const response = await fetch(`/api/sports/${kind}`, {
      cache: "no-store",
      headers: { "x-tenant-id": tenantId },
    });
    const payload = await response.json() as Payload;
    if (!response.ok) throw new Error(payload.error || "دریافت فهرست ناموفق بود.");
    setRows(kind === "coaches" ? payload.coaches ?? [] : payload.referees ?? []);
  }, [tenantId, kind, canRead]);

  useEffect(() => {
    if (!tenantId || !canRead) return;
    let active = true;
    void loadRows().catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "دریافت پرونده‌ها ناموفق بود.");
    });
    return () => { active = false; };
  }, [tenantId, canRead, loadRows]);

  function resetForm() {
    setEditingId(""); setChangeReason(""); setFullName(""); setSportType("");
    setSportCatalogueId(""); setCredentialLevel(""); setCredentialNumber("");
    setCategory(""); setNotes("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const wasEditing = Boolean(editingId);
    try {
      const body = {
        ...(wasEditing ? { id: editingId, change_reason: changeReason } : {}),
        full_name: fullName,
        sport_catalogue_id: sportCatalogueId || null,
        sport_type: sportType.trim() || null,
        credential_level: credentialLevel.trim() || null,
        credential_number: credentialNumber.trim() || null,
        category: category.trim() || null,
        notes: notes.trim() || null,
      };
      const response = await fetch(`/api/sports/${kind}`, {
        method: wasEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "ثبت پرونده ناموفق بود.");
      resetForm();
      await loadRows();
      setMessage(wasEditing ? "پرونده با موفقیت ویرایش و ثبت سابقه شد." : "پرونده با موفقیت ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ثبت پرونده ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  function edit(item: Personnel) {
    setEditingId(item.id); setChangeReason(""); setFullName(item.full_name);
    setSportType(item.sport_type ?? ""); setSportCatalogueId(item.sport_catalogue_id ?? "");
    setCredentialLevel(item.credential_level ?? ""); setCredentialNumber(item.credential_number ?? "");
    setCategory(item.category ?? ""); setNotes(item.notes ?? "");
    document.getElementById("personnel-form")?.scrollIntoView({ behavior: "smooth" });
  }

  async function toggleArchive(item: Personnel) {
    const archiving = item.status === "active";
    if (archiving && !window.confirm("پرونده حذف فیزیکی نمی‌شود و با حفظ سابقه بایگانی خواهد شد. ادامه می‌دهید؟")) return;
    const reason = window.prompt(`دلیل ${archiving ? "بایگانی" : "بازگردانی"} پرونده را وارد کنید (حداقل ۵ نویسه):`);
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setMessage("برای ثبت سابقه، دلیل باید دست‌کم ۵ نویسه باشد.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/sports/${kind}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: item.id, status: archiving ? "inactive" : "active", change_reason: reason.trim() }),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت پرونده ناموفق بود.");
      await loadRows();
      setMessage(archiving ? "پرونده بایگانی شد و سابقهٔ آن حفظ شد." : "پرونده دوباره فعال شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تغییر وضعیت پرونده ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready || (selected && !canRead)) {
    return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;
  }

  return <main className="content-area personnel-page" dir="rtl">
    <header className="welcome-row">
      <div><span className="eyebrow">{labels.eyebrow}</span><h1>{labels.title}</h1><p>پرونده‌های سازمان فعال؛ ثبت تغییرات با دلیل و حفظ تاریخچه انجام می‌شود.</p></div>
      <div className="record-actions"><Link href="/admin" className="button button-quiet">بازگشت به پنل مرکزی</Link><Link href="/" className="button button-quiet">وب‌سایت عمومی</Link></div>
    </header>

    {memberships.length > 1 && <label className="field personnel-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setRows([]); setTenantId(event.target.value); setMessage(""); resetForm(); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id} — {item.role}</option>)}</select></label>}
    {selected && <div className="organization-strip"><span>سازمان فعال</span><strong>{selected.sports_tenants?.name ?? "سازمان انتخاب‌شده"}</strong><span className="role-chip">نقش: {selected.role}</span></div>}
    {!tenantId && memberships.length > 0 && <div className="notice">برای مشاهده پرونده‌ها، سازمان فعال را انتخاب کنید.</div>}
    {message && <div className="notice" role="status" aria-live="polite">{message}</div>}

    {tenantId && <>
      {canEdit && <section className="content-panel" id="personnel-form">
        <div className="section-heading"><div><span className="eyebrow">RECORD MANAGEMENT</span><h2>{editingId ? `ویرایش پرونده ${labels.singular}` : `ثبت ${labels.singular} جدید`}</h2></div><span className="status-chip status-live">ذخیره سازمانی و ممیزی تغییرات</span></div>
        <form className="form-grid" onSubmit={submit}>
          <label className="field"><span>نام و نام خانوادگی</span><input required minLength={2} maxLength={150} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
          <SportCatalogueField tenantId={tenantId} value={sportCatalogueId} onChange={(id, name) => { setSportCatalogueId(id); setSportType(name); }} />
          {!sportCatalogueId && <label className="field"><span>رشته ورزشی</span><input required maxLength={100} value={sportType} onChange={(event) => setSportType(event.target.value)} /></label>}
          <label className="field"><span>سطح مدرک / درجه</span><input maxLength={120} value={credentialLevel} onChange={(event) => setCredentialLevel(event.target.value)} /></label>
          <label className="field"><span>شماره مدرک / کارت</span><input maxLength={100} value={credentialNumber} onChange={(event) => setCredentialNumber(event.target.value)} /></label>
          <label className="field"><span>رده یا حوزه تخصصی</span><input maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
          <label className="field field-wide"><span>یادداشت سازمانی (اختیاری)</span><textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          {editingId && <label className="field field-wide"><span>دلیل ویرایش (الزامی)</span><input required minLength={5} maxLength={500} value={changeReason} onChange={(event) => setChangeReason(event.target.value)} /></label>}
          <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? "در حال ذخیره…" : editingId ? "ذخیره ویرایش" : `ثبت ${labels.singular}`}</button>{editingId && <button type="button" className="button button-quiet" onClick={resetForm}>انصراف</button>}</div>
        </form>
      </section>}

      <section className="content-panel">
        <div className="section-heading"><div><span className="eyebrow">ORGANIZATION DIRECTORY</span><h2>فهرست {labels.title}</h2></div><span className="status-chip">{rows.length.toLocaleString("fa-IR")} پرونده</span></div>
        <div className="table-wrap"><table><thead><tr><th>نام</th><th>رشته</th><th>مدرک / درجه</th><th>شماره</th><th>رده</th><th>وضعیت</th><th>عملیات</th></tr></thead>
          <tbody>{rows.length ? rows.map((item) => <tr key={item.id}>
            <td>{item.full_name}</td><td>{item.sport_type || "—"}</td><td>{item.credential_level || "—"}</td><td>{item.credential_number || "—"}</td><td>{item.category || "—"}</td>
            <td><span className="table-status">{item.status === "active" ? "فعال" : "بایگانی"}</span></td>
            <td><div className="record-actions">{canEdit && <button type="button" className="button button-quiet" onClick={() => edit(item)}>ویرایش</button>}{canArchive && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void toggleArchive(item)}>{item.status === "active" ? "حذف / بایگانی" : "بازگردانی"}</button>}</div></td>
          </tr>) : <tr><td colSpan={7} className="empty-cell">برای این سازمان هنوز پرونده‌ای ثبت نشده است.</td></tr>}</tbody>
        </table></div>
        <p className="module-note">حذف فیزیکی در دسترس نیست. بایگانی یا بازگردانی با ثبت دلیل انجام می‌شود و تاریخچه فقط برای مالک یا مدیر سازمان قابل مشاهده است.</p>
      </section>
    </>}
    {!tenantId && memberships.length === 0 && <section className="content-panel"><p className="empty-cell">برای استفاده از این بانک، ابتدا حساب مدیر یا کارمند مجاز را به یک سازمان فعال متصل کنید.</p></section>}
  </main>;
}
