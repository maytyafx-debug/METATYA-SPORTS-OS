"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type Member = { id: string; full_name: string; sport_type: string | null; status: string };
type Position = { id: string; title: string; is_active: boolean };
type BoardTerm = {
  id: string; member_id: string; position_id: string; position_title_snapshot: string;
  start_date: string; end_date: string | null; notes: string | null; is_public?: boolean;
  sports_members: { full_name: string; sport_type: string | null; status: string } | null;
};
type ApiPayload = { error?: string; members?: Member[]; positions?: Position[]; terms?: BoardTerm[]; position?: Position; term?: BoardTerm };

export default function BoardManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [terms, setTerms] = useState<BoardTerm[]>([]);
  const [memberId, setMemberId] = useState("");
  const [positionId, setPositionId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [positionTitle, setPositionTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const apiFetch = useCallback(async (path: string, init: RequestInit = {}): Promise<ApiPayload> => {
    if (!tenantId) throw new Error("ابتدا سازمان فعال را انتخاب کنید.");
    const headers = new Headers(init.headers);
    headers.set("x-tenant-id", tenantId);
    if (init.body) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, cache: "no-store" });
    const payload = await response.json() as ApiPayload;
    if (response.status === 401) { router.replace("/login"); throw new Error("نشست شما منقضی شده است."); }
    if (!response.ok) throw new Error(payload.error || "درخواست ناموفق بود.");
    return payload;
  }, [tenantId, router]);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const [memberPayload, positionPayload, termPayload] = await Promise.all([
      apiFetch("/api/sports/members"),
      apiFetch("/api/sports/board/positions"),
      apiFetch("/api/sports/board"),
    ]);
    setMembers((memberPayload.members ?? []).filter((item) => item.status === "active"));
    setPositions(positionPayload.positions ?? []);
    setTerms(termPayload.terms ?? []);
  }, [apiFetch, tenantId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)")
          .eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((item) => item.role === "owner" || item.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای مدیریت هیئت‌رئیسه، نقش مالک یا مدیر سازمان لازم است.");
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!tenantId) { setMembers([]); setPositions([]); setTerms([]); return; }
    let active = true;
    setLoading(true);
    void load().catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت اطلاعات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  async function createPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/board/positions", { method: "POST", body: JSON.stringify({ title: positionTitle }) });
      setPositionTitle(""); await load(); setMessage("عنوان سمت ثبت شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت سمت ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function assignPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/board", { method: "POST", body: JSON.stringify({ member_id: memberId, position_id: positionId, start_date: startDate, notes }) });
      setMemberId(""); setPositionId(""); setNotes(""); await load(); setMessage("دوره مسئولیت ثبت شد و در تاریخچه باقی می‌ماند.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت مسئولیت ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function uploadMemberPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !memberId || !tenantId) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setMessage("تصویر باید JPG، PNG، WebP یا AVIF و حداکثر ۵ مگابایت باشد.");
      event.target.value = "";
      return;
    }
    setBusy(true); setMessage("");
    try {
      const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
      const path = `${tenantId}/${memberId}/${crypto.randomUUID()}.${extension}`;
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.storage.from("sports-member-profiles")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      await apiFetch("/api/sports/board/profile-photo", {
        method: "POST", body: JSON.stringify({ member_id: memberId, path }),
      });
      setMessage("تصویر پروفایل و تأیید مجوز انتشار ثبت شد؛ با انتشار مسئولیت، تصویر در سایت عمومی نمایش داده می‌شود.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "بارگذاری تصویر ناموفق بود.");
    } finally { setBusy(false); event.target.value = ""; }
  }

  async function togglePublic(term: BoardTerm) {
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/board", {
        method: "PATCH", body: JSON.stringify({ id: term.id, is_public: !term.is_public }),
      });
      await load();
      setMessage(term.is_public ? "نمایش عمومی این مسئولیت غیرفعال شد." : "این مسئولیت برای نمایش عمومی تأیید شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر نمایش عمومی ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function closeTerm(term: BoardTerm) {
    const endDate = window.prompt("تاریخ پایان مسئولیت را به صورت میلادی وارد کنید (YYYY-MM-DD):");
    if (!endDate) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/board", { method: "PATCH", body: JSON.stringify({ id: term.id, end_date: endDate }) });
      await load(); setMessage("پایان دوره ثبت شد؛ سابقه حذف نشد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت پایان دوره ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function togglePosition(position: Position) {
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/sports/board/positions", { method: "PATCH", body: JSON.stringify({ id: position.id, is_active: !position.is_active }) });
      await load(); setMessage(position.is_active ? "سمت غیرفعال شد؛ سوابق قبلی حفظ شدند." : "سمت دوباره فعال شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت سمت ناموفق بود."); }
    finally { setBusy(false); }
  }

  const activeTerms = terms.filter((term) => !term.end_date);
  const selectedTenant = memberships.find((item) => item.tenant_id === tenantId);

  return (
    <main className="content-area">
      <div className="board-management-shell">
        <header className="section-heading">
          <div><span className="eyebrow">BOARD GOVERNANCE</span><h1>اعضای هیئت‌رئیسه</h1><p>ثبت سمت‌ها، دوره مسئولیت و تاریخچه اعضای هیئت‌رئیسه سازمان.</p></div>
          <Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link>
        </header>

        {memberships.length > 1 && <section className="content-panel">
          <label className="field"><span>سازمان فعال</span><select value={tenantId} onChange={(event) => setTenantId(event.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((item) => <option key={item.tenant_id} value={item.tenant_id}>{item.sports_tenants?.name ?? item.tenant_id}</option>)}</select></label>
        </section>}
        {selectedTenant && <p className="module-note">سازمان انتخاب‌شده: {selectedTenant.sports_tenants?.name ?? "سازمان فعال"}</p>}

        {loading ? <section className="content-panel"><p>در حال دریافت اطلاعات…</p></section> : tenantId ? <>
          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">POSITION CATALOGUE</span><h2>تعریف سمت‌های هیئت‌رئیسه</h2></div><span className="status-chip status-live">قابل توسعه توسط مدیر</span></div>
            <p className="module-note">عنوان‌ها ثابت نیستند. سمت‌های موردنیاز سازمان را تعریف کنید؛ غیرفعال‌کردن سمت، سوابق قبلی را حذف نمی‌کند.</p>
            <form className="form-grid" onSubmit={createPosition}>
              <label className="field field-wide"><span>عنوان سمت جدید</span><input required minLength={2} maxLength={100} value={positionTitle} onChange={(event) => setPositionTitle(event.target.value)} placeholder="مثلاً رئیس، نایب‌رئیس، دبیر یا خزانه‌دار" /></label>
              <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت عنوان سمت</button></div>
            </form>
            <div className="record-list">{positions.map((position) => <article className="record-row" key={position.id}><div><strong>{position.title}</strong><small>{position.is_active ? "فعال" : "غیرفعال"}</small></div><button type="button" className="button button-quiet" disabled={busy} onClick={() => void togglePosition(position)}>{position.is_active ? "غیرفعال‌سازی" : "فعال‌سازی"}</button></article>)}{positions.length === 0 && <p className="empty-cell">هنوز عنوان سمتی ثبت نشده است.</p>}</div>
          </section>

          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">BOARD APPOINTMENT</span><h2>ثبت عضو و دوره مسئولیت</h2></div><span className="status-chip">اتصال به بانک اعضای موجود</span></div>
            {members.length === 0 || positions.filter((item) => item.is_active).length === 0
              ? <p className="empty-cell">برای ثبت مسئولیت، ابتدا باید عضو فعال و عنوان سمت فعال در همین سازمان وجود داشته باشد.</p>
              : <form className="form-grid" onSubmit={assignPosition}>
                <label className="field"><span>عضو سازمان</span><select required value={memberId} onChange={(event) => setMemberId(event.target.value)}><option value="">انتخاب عضو</option>{members.map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.sport_type ? " — " + item.sport_type : ""}</option>)}</select></label>
                <label className="field"><span>تصویر پرسنلی (با تأیید دریافت مجوز انتشار عمومی، حداکثر ۵ مگابایت)</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={!memberId || busy} onChange={(event) => void uploadMemberPhoto(event)} /></label>
                <label className="field"><span>سمت</span><select required value={positionId} onChange={(event) => setPositionId(event.target.value)}><option value="">انتخاب سمت</option>{positions.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                <label className="field"><span>تاریخ شروع مسئولیت (میلادی)</span><input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
                <label className="field field-wide"><span>توضیحات (اختیاری)</span><input maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
                <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت دوره مسئولیت</button></div>
              </form>}
          </section>

          <section className="content-panel">
            <div className="section-heading"><div><span className="eyebrow">BOARD ROSTER & HISTORY</span><h2>فهرست و تاریخچه هیئت‌رئیسه</h2></div><span className="status-chip">{activeTerms.length.toLocaleString("fa-IR")} مسئولیت فعال</span></div>
            <div className="record-list">{terms.map((term) => <article className="record-row" key={term.id}><div><strong>{term.sports_members?.full_name ?? "عضو ثبت‌شده"} — {term.position_title_snapshot}</strong><small>شروع: {term.start_date}{term.end_date ? " · پایان: " + term.end_date : " · در حال مسئولیت"}{term.notes ? " · " + term.notes : ""}{!term.end_date ? (term.is_public ? " · نمایش عمومی فعال" : " · فقط پنل مدیریت") : ""}</small></div>{!term.end_date && <div className="form-actions"><button type="button" className="button button-quiet" disabled={busy} onClick={() => void togglePublic(term)}>{term.is_public ? "لغو نمایش عمومی" : "نمایش در سایت عمومی"}</button><button type="button" className="button button-quiet" disabled={busy} onClick={() => void closeTerm(term)}>ثبت پایان مسئولیت</button></div>}</article>)}{terms.length === 0 && <p className="empty-cell">هنوز دوره‌ای برای هیئت‌رئیسه ثبت نشده است.</p>}</div>
          </section>
        </> : <section className="content-panel"><p className="empty-cell">{memberships.length ? "سازمان فعال را انتخاب کنید." : "دسترسی مدیریت هیئت‌رئیسه برای حساب شما تأیید نشد."}</p></section>}
        {message && <div className="notice" role="status" aria-live="polite">{message}</div>}
        <footer className="page-footer"><span>METATYA SPORTS MANAGEMENT OS</span><span>مدیریت ساختار سازمانی</span></footer>
      </div>
    </main>
  );
}
