"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ModuleKind = "organization" | "documents" | "assets";
type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type RecordRow = { id: string; status: string; [key: string]: unknown };
type Payload = { error?: string; units?: RecordRow[]; records?: RecordRow[]; assets?: RecordRow[] };
type FormState = Record<string, string>;

const pageInfo: Record<ModuleKind, { title: string; eyebrow: string; endpoint: string; note: string; blank: string }> = {
  organization: { title: "ساختار سازمانی", eyebrow: "ORGANIZATION UNITS", endpoint: "/api/sports/organization-units", note: "واحدها به‌صورت درختی و در محدودهٔ همین سازمان نگهداری می‌شوند. این بخش عضویت، نقش یا سازمان رسمی ایجاد نمی‌کند؛ نام‌ها باید فقط پس از تأیید مرجع مربوط ثبت شوند.", blank: "واحد سازمانی ثبت نشده است." },
  documents: { title: "اسناد و مکاتبات", eyebrow: "CORRESPONDENCE REGISTER", endpoint: "/api/sports/correspondence", note: "این دفتر فقط فراداده و وضعیت پیگیری را نگه می‌دارد؛ فایل پیوست، ارسال نامه و اتصال بیرونی فعال نیست. از درج متن محرمانه در توضیحات خودداری کنید.", blank: "پروندهٔ مکاتبه‌ای ثبت نشده است." },
  assets: { title: "اموال و امکانات", eyebrow: "ASSET REGISTER", endpoint: "/api/sports/assets", note: "این فهرست مستقل از اماکن و سالن‌های رزرو است. هیچ فهرست رسمی یا قیمت‌گذاری وارد نشده؛ اطلاعات را فقط پس از تطبیق با موجودی واقعی ثبت کنید.", blank: "دارایی‌ای ثبت نشده است." },
};

const initialForm: Record<ModuleKind, FormState> = {
  organization: { name: "", unit_type: "", parent_unit_id: "", description: "" },
  documents: { direction: "incoming", reference_number: "", subject: "", sender_label: "", recipient_label: "", occurred_on: "", notes: "" },
  assets: { name: "", asset_tag: "", category: "", quantity: "1", location_label: "", description: "" },
};

function statusText(status: string, kind: ModuleKind) {
  if (kind === "organization") return status === "archived" ? "بایگانی" : "فعال";
  if (kind === "documents") return ({ open: "باز", closed: "بسته‌شده", archived: "بایگانی" } as Record<string, string>)[status] ?? status;
  return ({ active: "فعال", maintenance: "در تعمیر/نگهداری", archived: "بایگانی" } as Record<string, string>)[status] ?? status;
}

export default function SupportRegistryPage({ kind }: { kind: ModuleKind }) {
  const info = pageInfo[kind];
  const route = `/admin/${kind === "organization" ? "organization" : kind}`;
  const allowed = useMemo(() => (role: string) => {
    if (kind === "documents") return role === "owner" || role === "admin";
    return role === "owner" || role === "admin" || (kind === "assets" && role === "staff") || (kind === "organization" && role === "staff");
  }, [kind]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [form, setForm] = useState<FormState>(initialForm[kind]);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const selected = memberships.find((item) => item.tenant_id === tenantId);
  const canManage = selected?.role === "owner" || selected?.role === "admin";
  const canWrite = kind === "documents" ? Boolean(canManage) : kind === "organization" ? Boolean(canManage) : Boolean(canManage || selected?.role === "staff");

  const apiFetch = useCallback(async (method = "GET", body?: unknown): Promise<Payload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers({ "x-tenant-id": tenantId });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch(info.endpoint, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    const payload = await response.json() as Payload;
    if (response.status === 401) { window.location.assign(`/login?next=${encodeURIComponent(route)}`); throw new Error("برای ادامه وارد حساب مجاز شوید."); }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId, info.endpoint, route]);

  const load = useCallback(async () => {
    const payload = await apiFetch();
    const list = kind === "organization" ? payload.units : kind === "documents" ? payload.records : payload.assets;
    setRows(list ?? []);
  }, [apiFetch, kind]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.assign(`/login?next=${encodeURIComponent(route)}`); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const permitted = ((data ?? []) as unknown as Membership[]).filter((item) => allowed(item.role));
        if (active) {
          setMemberships(permitted);
          if (permitted.length === 1) setTenantId(permitted[0].tenant_id);
          if (!permitted.length) setMessage("برای این بخش، عضویت فعال با نقش مجاز پیدا نشد.");
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "دریافت دسترسی سازمانی ناموفق بود.");
      } finally { if (active) setReady(true); }
    }
    void initialize();
    return () => { active = false; };
  }, [allowed, route]);

  useEffect(() => {
    if (!tenantId || !selected) return;
    let active = true;
    void load().then(() => { if (active) setMessage(""); }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت فهرست ناموفق بود."); });
    return () => { active = false; };
  }, [tenantId, selected, load]);

  function resetForm() { setForm(initialForm[kind]); setEditingId(""); }
  function beginEdit(item: RecordRow) {
    setEditingId(item.id);
    const stringValue = (key: string) => item[key] == null ? "" : String(item[key]);
    if (kind === "organization") setForm({ name: stringValue("name"), unit_type: stringValue("unit_type"), parent_unit_id: stringValue("parent_unit_id"), description: stringValue("description") });
    else if (kind === "documents") setForm({ direction: stringValue("direction"), reference_number: stringValue("reference_number"), subject: stringValue("subject"), sender_label: stringValue("sender_label"), recipient_label: stringValue("recipient_label"), occurred_on: stringValue("occurred_on").slice(0,10), notes: stringValue("notes") });
    else setForm({ name: stringValue("name"), asset_tag: stringValue("asset_tag"), category: stringValue("category"), quantity: stringValue("quantity") || "1", location_label: stringValue("location_label"), description: stringValue("description") });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      let body: Record<string, unknown> = { ...form };
      if (kind === "organization") body = { ...body, parent_unit_id: form.parent_unit_id || null };
      if (kind === "documents") body = { ...body, occurred_on: form.occurred_on || null };
      if (kind === "assets") body = { ...body, quantity: Number(form.quantity) };
      if (editingId) {
        const changeReason = window.prompt("دلیل اصلاح را وارد کنید (حداقل ۵ نویسه):")?.trim();
        if (!changeReason || changeReason.length < 5) { setMessage("برای ثبت سابقه، دلیل تغییر حداقل ۵ نویسه‌ای لازم است."); return; }
        await apiFetch("PATCH", { ...body, id: editingId, action: "update", change_reason: changeReason });
      } else await apiFetch("POST", body);
      resetForm(); await load(); setMessage(editingId ? "تغییر با سابقهٔ ممیزی ذخیره شد." : "رکورد در سازمان فعال ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ذخیرهٔ رکورد ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function lifecycle(item: RecordRow, action: string, extra: Record<string, unknown> = {}) {
    const label = ({ archive: "بایگانی", restore: "بازگردانی", close: "بستن", reopen: "بازکردن" } as Record<string, string>)[action] ?? "تغییر وضعیت";
    const reason = window.prompt(`دلیل ${label} را وارد کنید (حداقل ۵ نویسه):`)?.trim();
    if (!reason || reason.length < 5) { setMessage("برای ثبت سابقه، دلیل تغییر حداقل ۵ نویسه‌ای لازم است."); return; }
    setBusy(true); setMessage("");
    try {
      await apiFetch("PATCH", { id: item.id, action, change_reason: reason, ...extra });
      await load(); setMessage(`عملیات «${label}» با ثبت سابقه انجام شد.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود."); }
    finally { setBusy(false); }
  }

  if (!ready) return <main className="loading-screen"><div className="loading-card">در حال بررسی دسترسی…</div></main>;
  return <main className="inquiry-admin" dir="rtl">
    <header className="inquiry-admin-header"><div><Link href="/" className="public-brand"><span className="public-brand-mark">M</span><span><strong>METATYA</strong><small>SPORTS MANAGEMENT OS</small></span></Link><h1>{info.title}</h1><p>{info.note}</p></div><div className="public-portal-admin-actions"><Link className="button button-quiet" href="/admin">بازگشت به پنل مدیریت</Link><Link className="button button-quiet" href="/">مشاهده درگاه عمومی</Link></div></header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => { setRows([]); setTenantId(event.target.value); setMessage(""); }}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id} — {item.role}</option>)}</select></label>}
    {selected && <div className="organization-strip"><span>سازمان فعال</span><strong>{selected.sports_tenants?.name ?? "سازمان انتخاب‌شده"}</strong><span className="role-chip">نقش: {selected.role}</span></div>}
    {!selected && memberships.length > 0 && <div className="notice">برای ادامه، سازمان مجاز را انتخاب کنید.</div>}
    {selected && <>
      {canWrite && <section className="inquiry-list"><div className="section-heading"><div><span className="eyebrow">{info.eyebrow}</span><h2>{editingId ? "ویرایش رکورد" : "ثبت رکورد جدید"}</h2></div><span className="status-chip">سازمان‌محور · دلیل تغییر ثبت می‌شود</span></div>
        <form className="form-grid" onSubmit={submit}>
          {kind === "organization" && <>
            <label className="field"><span>نام واحد</span><input required minLength={2} maxLength={160} value={form.name} onChange={(event) => setForm({ ...form,name:event.target.value })} /></label>
            <label className="field"><span>نوع واحد</span><input required minLength={2} maxLength={80} placeholder="برای نمونه: کمیته، شهرستان، واحد" value={form.unit_type} onChange={(event) => setForm({ ...form,unit_type:event.target.value })} /></label>
            <label className="field"><span>واحد بالادست (اختیاری)</span><select value={form.parent_unit_id} onChange={(event) => setForm({ ...form,parent_unit_id:event.target.value })}><option value="">بدون واحد بالادست</option>{rows.filter((row) => row.status === "active" && row.id !== editingId).map((row) => <option key={row.id} value={row.id}>{String(row.name)}</option>)}</select></label>
            <label className="field"><span>توضیح (اختیاری)</span><input maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form,description:event.target.value })} /></label>
          </>}
          {kind === "documents" && <>
            <label className="field"><span>جهت</span><select value={form.direction} onChange={(event) => setForm({ ...form,direction:event.target.value })}><option value="incoming">وارده</option><option value="outgoing">صادره</option><option value="internal">داخلی</option></select></label>
            <label className="field"><span>شمارهٔ مرجع (اختیاری)</span><input maxLength={100} value={form.reference_number} onChange={(event) => setForm({ ...form,reference_number:event.target.value })} /></label>
            <label className="field field-wide"><span>موضوع</span><input required minLength={2} maxLength={240} value={form.subject} onChange={(event) => setForm({ ...form,subject:event.target.value })} /></label>
            <label className="field"><span>فرستنده (برچسب)</span><input maxLength={180} value={form.sender_label} onChange={(event) => setForm({ ...form,sender_label:event.target.value })} /></label>
            <label className="field"><span>گیرنده (برچسب)</span><input maxLength={180} value={form.recipient_label} onChange={(event) => setForm({ ...form,recipient_label:event.target.value })} /></label>
            <label className="field"><span>تاریخ</span><input type="date" value={form.occurred_on} onChange={(event) => setForm({ ...form,occurred_on:event.target.value })} /></label>
            <label className="field field-wide"><span>یادداشت پیگیری (غیرمحرمانه)</span><textarea rows={3} maxLength={4000} value={form.notes} onChange={(event) => setForm({ ...form,notes:event.target.value })} /></label>
          </>}
          {kind === "assets" && <>
            <label className="field"><span>نام دارایی</span><input required minLength={2} maxLength={180} value={form.name} onChange={(event) => setForm({ ...form,name:event.target.value })} /></label>
            <label className="field"><span>شناسهٔ داخلی (اختیاری)</span><input maxLength={100} value={form.asset_tag} onChange={(event) => setForm({ ...form,asset_tag:event.target.value })} /></label>
            <label className="field"><span>دسته‌بندی</span><input maxLength={100} value={form.category} onChange={(event) => setForm({ ...form,category:event.target.value })} /></label>
            <label className="field"><span>تعداد</span><input type="number" min="1" step="1" required value={form.quantity} onChange={(event) => setForm({ ...form,quantity:event.target.value })} /></label>
            <label className="field"><span>محل نگهداری</span><input maxLength={180} value={form.location_label} onChange={(event) => setForm({ ...form,location_label:event.target.value })} /></label>
            <label className="field"><span>توضیحات</span><input maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form,description:event.target.value })} /></label>
          </>}
          <div className="form-actions"><button className="button button-primary" disabled={busy}>{editingId ? "ذخیره ویرایش" : "ثبت رکورد"}</button>{editingId && <button type="button" className="button button-quiet" onClick={resetForm}>انصراف</button>}</div>
        </form>
      </section>}
      <section className="inquiry-list"><div className="section-heading"><div><span className="eyebrow">REGISTERED RECORDS</span><h2>فهرست ثبت‌شده</h2></div><span className="status-chip">{rows.length.toLocaleString("fa-IR")} ردیف</span></div>
        {rows.length ? <div className="record-list">{rows.map((item) => <article className="record-row" key={item.id}><div>
          {kind === "organization" && <><strong>{String(item.name)} <span className="status-chip">{statusText(item.status,kind)}</span></strong><small>{String(item.unit_type)} · بالادست: {rows.find((parent) => parent.id === item.parent_unit_id)?.name ? String(rows.find((parent) => parent.id === item.parent_unit_id)?.name) : "—"}{item.description ? ` · ${String(item.description)}` : ""}</small></>}
          {kind === "documents" && <><strong>{String(item.subject)} <span className="status-chip">{statusText(item.status,kind)}</span></strong><small>{{incoming:"وارده",outgoing:"صادره",internal:"داخلی"}[String(item.direction)] ?? String(item.direction)} · {String(item.reference_number || "بدون شماره")}{item.occurred_on ? ` · ${String(item.occurred_on)}` : ""} · فرستنده: {String(item.sender_label || "—")} · گیرنده: {String(item.recipient_label || "—")}</small>{item.notes && <small>{String(item.notes)}</small>}</>}
          {kind === "assets" && <><strong>{String(item.name)} <span className="status-chip">{statusText(item.status,kind)}</span></strong><small>تعداد: {Number(item.quantity).toLocaleString("fa-IR")} · شناسه: {String(item.asset_tag || "—")} · دسته: {String(item.category || "—")} · محل: {String(item.location_label || "—")}</small>{item.description && <small>{String(item.description)}</small>}</>}
        </div><div className="record-actions">{canWrite && item.status !== "archived" && <button className="button button-quiet" disabled={busy} onClick={() => beginEdit(item)}>ویرایش</button>}
          {kind === "organization" && canManage && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,item.status === "archived" ? "restore" : "archive")}>{item.status === "archived" ? "بازگردانی" : "بایگانی"}</button>}
          {kind === "documents" && canManage && <>
            {item.status === "open" && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"close")}>بستن</button>}
            {item.status === "closed" && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"reopen")}>بازکردن</button>}
            {item.status !== "archived" && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"archive")}>بایگانی</button>}
            {item.status === "archived" && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"restore")}>بازگردانی</button>}
          </>}
          {kind === "assets" && canManage && item.status !== "archived" && <><button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"status",{ status: item.status === "maintenance" ? "active" : "maintenance" })}>{item.status === "maintenance" ? "فعال‌سازی" : "ثبت تعمیر/نگهداری"}</button><button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"status",{ status: "archived" })}>بایگانی</button></>}
          {kind === "assets" && canManage && item.status === "archived" && <button className="button button-quiet" disabled={busy} onClick={() => void lifecycle(item,"status",{ status: "active" })}>بازگردانی</button>}
        </div></article>)}</div> : <p className="empty-cell">{info.blank}</p>}
        <p className="module-note">حذف فیزیکی غیرفعال است؛ ویرایش و تغییر وضعیت در تاریخچهٔ ممیزی نگهداری می‌شود.</p>
      </section>
    </>}
    {message && <p className="admin-inquiry-feedback" role="status" aria-live="polite">{message}</p>}
  </main>;
}
