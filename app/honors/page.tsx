"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import SportCatalogueField from "@/components/sports/sport-catalogue-field";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string } | null };
type MemberOption = { id: string; full_name: string; sport_type: string | null; status: string };
type Honor = {
  subject_kind?: "person" | "team"; member_id?: string | null; team_name?: string | null; is_archived?: boolean;
  id: string; sport_catalogue_id: string | null; honor_type: "championship" | "cup" | "medal" | "title" | "achievement";
  title: string; competition_name: string | null; sport_type: string | null; achievement_year: number;
  achievement_level: string | null; description: string | null; image_path: string | null; image_preview_url: string | null;
  recipient_display: string | null; subject_name: string | null; consent_status: "pending" | "approved" | "not_required" | "revoked";
  achievement_date: string | null; medal_type: "gold" | "silver" | "bronze" | null; document_path: string | null; document_preview_url: string | null;
  minor_subject: boolean; guardian_consent_confirmed: boolean; is_public: boolean;
};
const typeLabels = { championship: "قهرمانی", cup: "جام و کاپ", medal: "مدال", title: "عنوان", achievement: "دستاورد" };
const levelLabels: Record<string, string> = { local: "شهرستانی", provincial: "استانی", national: "کشوری", international: "بین‌المللی" };

export default function HonorsManagementPage() {
  const router = useRouter();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [honors, setHonors] = useState<Honor[]>([]);
  const [memberOptions, setMemberOptions] = useState<MemberOption[]>([]);
  const [editingHonorId, setEditingHonorId] = useState<string | null>(null);
  const [subjectKind, setSubjectKind] = useState<"person" | "team">("person");
  const [memberId, setMemberId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [honorType, setHonorType] = useState<Honor["honor_type"]>("championship");
  const [title, setTitle] = useState("");
  const [competition, setCompetition] = useState("");
  const [sport, setSport] = useState("");
  const [sportCatalogueId, setSportCatalogueId] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [achievementDate, setAchievementDate] = useState(new Date().toISOString().slice(0, 10));
  const [medalType, setMedalType] = useState<"gold" | "silver" | "bronze" | "">("");
  const [documentPath, setDocumentPath] = useState("");
  const [level, setLevel] = useState("provincial");
  const [description, setDescription] = useState("");
  const [imagePath, setImagePath] = useState("");
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [imageUploading, setImageUploading] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [consent, setConsent] = useState<"pending" | "approved" | "not_required">("pending");
  const [minor, setMinor] = useState(false);
  const [guardian, setGuardian] = useState(false);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch("/api/sports/honors", { headers: { "x-tenant-id": id }, cache: "no-store" });
    const payload = await response.json();
    if (response.status === 401) { router.replace("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "دریافت افتخارات ناموفق بود.");
    setHonors(payload.honors ?? []);
  }, [router]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/login"); return; }
        const { data, error } = await supabase.from("sports_tenant_memberships")
          .select("tenant_id,role,sports_tenants!inner(name,status)").eq("user_id", user.id).eq("status", "active").eq("sports_tenants.status", "active");
        if (error) throw error;
        const managers = ((data ?? []) as unknown as Membership[]).filter((m) => m.role === "owner" || m.role === "admin");
        if (!active) return;
        setMemberships(managers);
        if (managers.length === 1) setTenantId(managers[0].tenant_id);
        if (!managers.length) setMessage("برای مدیریت ویترین افتخارات به نقش مدیر یا مالک سازمان نیاز دارید.");
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "آماده‌سازی صفحه ناموفق بود."); }
      finally { if (active) setLoading(false); }
    }
    void init();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    setHonors([]); resetHonorForm(); setTitle(""); setCompetition(""); setSport(""); setSportCatalogueId("");
    setYear(String(new Date().getFullYear())); setAchievementDate(new Date().toISOString().slice(0, 10)); setMedalType(""); setDocumentPath(""); setLevel("provincial"); setDescription(""); setImagePath("");
    setImagePreviewUrl(""); setRecipient(""); setConsent("pending"); setMinor(false); setGuardian(false);
    if (!tenantId) return;
    let active = true; setLoading(true);
    void load(tenantId).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت افتخارات ناموفق بود."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId, load]);

  useEffect(() => {
    if (!tenantId) { setMemberOptions([]); return; }
    let active = true;
    void fetch("/api/sports/members", { headers: { "x-tenant-id": tenantId }, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "دریافت فهرست اشخاص ناموفق بود.");
        if (active) setMemberOptions(payload.members ?? []);
      })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "دریافت فهرست اشخاص ناموفق بود."); });
    return () => { active = false; };
  }, [tenantId]);

  function resetHonorForm() {
    setEditingHonorId(null); setSubjectKind("person"); setMemberId(""); setTeamName(""); setTeamMemberIds([]);
    setTitle(""); setCompetition(""); setDescription(""); setSport(""); setSportCatalogueId("");
    setImagePath(""); setImagePreviewUrl(""); setDocumentPath(""); setRecipient(""); setMedalType("");
    setConsent("pending"); setMinor(false); setGuardian(false);
  }

  function editHonor(honor: Honor) {
    if (honor.subject_kind === "team") { setMessage("ویرایش رکورد تیمی در این نسخه هنوز فعال نشده است؛ رکورد محفوظ است."); return; }
    setEditingHonorId(honor.id); setSubjectKind("person"); setMemberId(honor.member_id ?? "");
    setTeamName(""); setTeamMemberIds([]); setHonorType(honor.honor_type); setTitle(honor.title);
    setCompetition(honor.competition_name ?? ""); setSport(honor.sport_type ?? ""); setSportCatalogueId(honor.sport_catalogue_id ?? "");
    setYear(String(honor.achievement_year)); setAchievementDate(honor.achievement_date ?? String(honor.achievement_year) + "-01-01");
    setMedalType(honor.medal_type ?? ""); setLevel(honor.achievement_level ?? "provincial");
    setDescription(honor.description ?? ""); setImagePath(honor.image_path ?? ""); setImagePreviewUrl(honor.image_preview_url ?? "");
    setDocumentPath(honor.document_path ?? ""); setRecipient(honor.subject_name ?? honor.recipient_display ?? "");
    setConsent(honor.consent_status === "revoked" ? "pending" : honor.consent_status === "not_required" ? "not_required" : honor.consent_status);
    setMinor(honor.minor_subject); setGuardian(honor.guardian_consent_confirmed);
    setMessage("افتخار برای ویرایش بارگذاری شد.");
    document.getElementById("honor-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function archiveHonor(honor: Honor) {
    if (!window.confirm("این افتخار بایگانی شود؟ رکورد و مدارک حذف نمی‌شوند و فقط از فهرست فعال خارج می‌شود.")) return;
    setBusy(honor.id); setMessage("");
    try {
      const response = await fetch("/api/sports/honors", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: honor.id, action: "archive" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "بایگانی افتخار ناموفق بود.");
      if (editingHonorId === honor.id) resetHonorForm();
      await load(tenantId); setMessage("افتخار بایگانی شد؛ سوابق و مدارک حفظ شدند.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "بایگانی افتخار ناموفق بود."); }
    finally { setBusy(""); }
  }

  async function createHonor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const body = {
        ...(editingHonorId ? { id: editingHonorId, action: "edit" } : {}),
        subject_kind: subjectKind, member_id: subjectKind === "person" ? (memberId || null) : null,
        team_name: subjectKind === "team" ? teamName : null, member_ids: subjectKind === "team" ? teamMemberIds : [],
        honor_type: honorType, title, competition_name: competition || null, sport_type: sport || null, sport_catalogue_id: sportCatalogueId || null,
        achievement_year: Number(year), achievement_level: level || null, description: description || null,
        image_path: imagePath || null, document_path: documentPath || null,
        subject_name: subjectKind === "person" ? recipient || null : null,
        recipient_display: subjectKind === "person" && consent === "approved" ? recipient || null : null,
        achievement_date: achievementDate || year + "-01-01", medal_type: medalType || null,
        consent_status: subjectKind === "team" ? "not_required" : consent,
        minor_subject: subjectKind === "person" && minor,
        guardian_consent_confirmed: subjectKind === "person" && guardian,
      };
      const response = await fetch("/api/sports/honors", {
        method: editingHonorId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت یا ویرایش افتخار انجام نشد.");
      resetHonorForm();
      await load(tenantId);
      setMessage(editingHonorId ? "اصلاحات افتخار ذخیره شد." : subjectKind === "team" ? "افتخار تیمی به‌صورت یک رکورد واحد ثبت شد." : "افتخار ثبت شد و تا زمان تأیید رضایت منتشر نمی‌شود.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت یا ویرایش افتخار ناموفق بود."); }
    finally { setSaving(false); }
  }

  async function confirmConsent(honor: Honor) {
    const guardianRequired = honor.minor_subject;
    const accepted = window.confirm(guardianRequired
      ? "آیا رضایت مستند فرد و تأیید سرپرست قانونی را دریافت و بررسی کرده‌اید؟"
      : "آیا رضایت مستند برای نمایش نام/هویت فرد را دریافت و بررسی کرده‌اید؟");
    if (!accepted) return;
    setBusy(honor.id); setMessage("");
    try {
      const response = await fetch("/api/sports/honors", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: honor.id, action: "consent", confirmed: true, guardian_confirmed: guardianRequired }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ثبت بررسی رضایت ناموفق بود.");
      await load(tenantId); setMessage("بررسی رضایت ثبت شد. اکنون می‌توانید افتخار را منتشر کنید.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت بررسی رضایت ناموفق بود."); }
    finally { setBusy(""); }
  }

  async function toggle(honor: Honor) {
    setBusy(honor.id); setMessage("");
    try {
      const response = await fetch("/api/sports/honors", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ id: honor.id, action: "publish", publish: !honor.is_public }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تغییر وضعیت انتشار ناموفق بود.");
      await load(tenantId); setMessage(honor.is_public ? "نمایش افتخار در سایت عمومی لغو شد." : "افتخار در ویترین عمومی منتشر شد.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود."); }
    finally { setBusy(""); }
  }

  return <main className="admin-inquiries" dir="rtl">
    <header className="admin-inquiries-header">
      <div><span className="public-eyebrow">UNIFIED HONORS & HALL OF FAME</span><h1>مدیریت افتخارات و تالار افتخارات</h1><p>یک پرونده واحد برای قهرمانی‌ها، مدال‌ها، گواهی‌ها و قهرمانان؛ با حفظ رضایت، مدارک و کنترل انتشار عمومی.</p><Link href="/hall-of-fame" className="button button-quiet">مشاهده تالار افتخارات عمومی</Link></div>
      <Link href="/admin" className="button button-quiet">بازگشت به داشبورد</Link>
    </header>
    {memberships.length > 1 && <label className="field inquiry-tenant"><span>سازمان فعال</span><select value={tenantId} onChange={(e) => setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map((m) => <option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name ?? m.tenant_id}</option>)}</select></label>}
    {message && <p className="admin-inquiry-feedback" role="status">{message}</p>}
    {tenantId && <form id="honor-editor" className="admin-inquiry-section announcement-editor" onSubmit={createHonor}>
      <h2>{editingHonorId ? "ویرایش افتخار" : "ثبت افتخار جدید"}</h2>
      <label>نوع پرونده افتخار<select value={subjectKind} disabled={Boolean(editingHonorId)} onChange={(e) => { setSubjectKind(e.target.value as "person" | "team"); setMemberId(""); setTeamName(""); setTeamMemberIds([]); setRecipient(""); }}><option value="person">افتخار فردی</option><option value="team">افتخار تیمی (یک رکورد برای کل تیم)</option></select></label>
      {subjectKind === "person" ? <label>اتصال به پرونده هویتی شخص (اختیاری)<select value={memberId} onChange={(e) => setMemberId(e.target.value)}><option value="">بدون اتصال به پرونده موجود</option>{memberOptions.map((m) => <option key={m.id} value={m.id}>{m.full_name}{m.sport_type ? " · " + m.sport_type : ""}</option>)}</select><small>در صورت انتخاب، افتخار به پرونده اصلی شخص متصل می‌شود.</small></label> : <><label>نام تیم<input required minLength={2} maxLength={160} value={teamName} onChange={(e) => setTeamName(e.target.value)} /></label><label>اعضای مرتبط با این افتخار (اختیاری)<select multiple value={teamMemberIds} onChange={(e) => setTeamMemberIds(Array.from(e.target.selectedOptions, (option) => option.value))}>{memberOptions.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select><small>این پیوندها شمار مدال تیمی را افزایش نمی‌دهند؛ مدال فقط یک بار شمرده می‌شود.</small></label></>}
      <label>نوع افتخار<select value={honorType} onChange={(e) => setHonorType(e.target.value as Honor["honor_type"])}><option value="championship">قهرمانی</option><option value="cup">جام و کاپ</option><option value="medal">مدال</option><option value="title">عنوان</option><option value="achievement">دستاورد</option></select></label>
      <label>عنوان افتخار<input required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً قهرمانی مسابقات..." /></label>
      <label>نام مسابقه یا رویداد<input maxLength={200} value={competition} onChange={(e) => setCompetition(e.target.value)} /></label>
      <div className="announcement-dates">
        <SportCatalogueField tenantId={tenantId} value={sportCatalogueId} onChange={(id, name) => { setSportCatalogueId(id); setSport(name); }} />
      {!sportCatalogueId && <label>رشته ورزشی (متن آزاد)<input maxLength={100} value={sport} onChange={(e) => setSport(e.target.value)} /></label>}
        <label>تاریخ کسب افتخار<input required type="date" value={achievementDate} onChange={(e) => { setAchievementDate(e.target.value); setYear(e.target.value.slice(0, 4)); }} /></label>
      <label>نوع مدال<select value={medalType} onChange={(e) => setMedalType(e.target.value as typeof medalType)}><option value="">بدون مدال مشخص</option><option value="gold">طلا</option><option value="silver">نقره</option><option value="bronze">برنز</option></select></label>
      </div>
      <label>سطح افتخار<select value={level} onChange={(e) => setLevel(e.target.value)}><option value="local">شهرستانی</option><option value="provincial">استانی</option><option value="national">کشوری</option><option value="international">بین‌المللی</option></select></label>
      <label>تصویر جام، کاپ یا مدرک
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={imageUploading || !tenantId} onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setMessage("");
          if (!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)) { setMessage("فقط تصویر JPG، PNG، WebP یا AVIF مجاز است."); event.target.value = ""; return; }
          if (file.size > 8 * 1024 * 1024) { setMessage("حجم تصویر باید حداکثر ۸ مگابایت باشد."); event.target.value = ""; return; }
          setImageUploading(true);
          try {
            const supabase = createSupabaseBrowserClient();
            const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
            const objectPath = tenantId + "/" + crypto.randomUUID() + "." + extension;
            const { data, error } = await supabase.storage.from("sports-honors").upload(objectPath, file, {
              cacheControl: "3600", contentType: file.type, upsert: false,
            });
            if (error) throw error;
            const { data: signedPreview, error: previewError } = await supabase.storage.from("sports-honors").createSignedUrl(data.path, 3600);
            if (previewError) throw previewError;
            setImagePath(data.path);
            setImagePreviewUrl(signedPreview.signedUrl);
            setMessage("تصویر با موفقیت بارگذاری شد؛ پس از ذخیره افتخار به آن متصل می‌شود.");
          } catch (error) { setMessage(error instanceof Error ? error.message : "بارگذاری تصویر ناموفق بود."); }
          finally { setImageUploading(false); event.target.value = ""; }
        }} />
      </label>
      {imageUploading && <small role="status">در حال بارگذاری تصویر…</small>}
      {imagePreviewUrl && <div className="honor-upload-preview"><img src={imagePreviewUrl} alt="پیش‌نمایش تصویر افتخار" /><button type="button" onClick={async () => {
        if (imagePath) {
          const { error } = await createSupabaseBrowserClient().storage.from("sports-honors").remove([imagePath]);
          if (error) { setMessage("حذف تصویر از مخزن ناموفق بود."); return; }
        }
        setImagePath(""); setImagePreviewUrl(""); setMessage("تصویر از پیش‌نویس حذف شد.");
      }}>حذف تصویر از پیش‌نویس</button></div>}
      <label>مدرک یا گواهی (PDF یا تصویر)<input type="file" accept="application/pdf,image/jpeg,image/png" disabled={imageUploading || !tenantId} onChange={async (event) => {
        const file = event.target.files?.[0]; if (!file) return;
        if (!["application/pdf","image/jpeg","image/png"].includes(file.type) || file.size > 8 * 1024 * 1024) { setMessage("قالب مدرک معتبر نیست یا حجم آن بیش از ۸ مگابایت است."); event.target.value = ""; return; }
        setImageUploading(true);
        try {
          const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/jpeg" ? "jpg" : "png";
          const objectPath = tenantId + "/" + crypto.randomUUID() + "." + extension;
          const { data, error } = await createSupabaseBrowserClient().storage.from("sports-honors").upload(objectPath, file, { cacheControl: "3600", contentType: file.type, upsert: false });
          if (error) throw error;
          setDocumentPath(data.path); setMessage("مدرک در مخزن خصوصی بارگذاری شد.");
        } catch (error) { setMessage(error instanceof Error ? error.message : "بارگذاری مدرک ناموفق بود."); }
        finally { setImageUploading(false); event.target.value = ""; }
      }} />{documentPath && <small>مدرک بارگذاری‌شده: {documentPath.split("/").pop()}</small>}</label>
      <label>توضیحات کوتاه<textarea rows={3} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      {subjectKind === "person" && <><label>نام نمایشی فرد (اختیاری)<input maxLength={120} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="در صورت نداشتن رضایت، خالی بماند" /></label>
      <label>وضعیت رضایت<select value={consent} onChange={(e) => setConsent(e.target.value as typeof consent)}><option value="pending">در انتظار بررسی رضایت</option><option value="approved">رضایت ثبت و تأیید شده</option><option value="not_required">نیازی به نمایش هویت فرد نیست</option></select></label>
      <label className="public-check"><input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} /> این افتخار شامل فرد زیر سن قانونی است</label>
      {minor && <label className="public-check"><input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} /> رضایت سرپرست قانونی برای نمایش اطلاعات هویتی دریافت و بررسی شده است</label>}</>}
      <div className="form-actions"><button type="submit" disabled={saving || imageUploading}>{saving ? "در حال ذخیره…" : editingHonorId ? "ذخیره اصلاحات" : subjectKind === "team" ? "ثبت یک افتخار تیمی" : "ذخیره پیش‌نویس افتخار"}</button>{editingHonorId && <button type="button" className="button button-quiet" disabled={saving} onClick={resetHonorForm}>انصراف از ویرایش</button>}</div>
      <small>تصویر و نام افراد بدون رضایت معتبر منتشر نمی‌شود. برای افراد زیر سن قانونی، تأیید سرپرست نیز الزامی است.</small>
    </form>}
    <section className="admin-inquiry-section"><h2>افتخارات ثبت‌شده</h2>
      {loading ? <p>در حال دریافت…</p> : !tenantId ? <p>برای ادامه، سازمان را انتخاب کنید.</p> : honors.length === 0 ? <p>هنوز افتخاری ثبت نشده است.</p> : honors.map((h) => <article className="admin-inquiry-card" key={h.id}>
        <div className="admin-honor-summary">{h.image_preview_url && <img src={h.image_preview_url} alt="" />}<div><strong>{h.title}</strong><p>{h.subject_kind === "team" ? (h.team_name || "تیم") + " · " : h.subject_name || h.recipient_display ? (h.subject_name || h.recipient_display) + " · " : ""}{typeLabels[h.honor_type]} · {h.sport_type || "رشته نامشخص"} · {h.achievement_date || h.achievement_year} · {h.medal_type ? ({ gold: "طلا", silver: "نقره", bronze: "برنز" }[h.medal_type]) : ""} · {h.achievement_level ? levelLabels[h.achievement_level] : ""}</p><small>{h.is_public ? "منتشرشده" : "پیش‌نویس خصوصی"}{h.consent_status === "revoked" ? " · رضایت لغوشده" : (h.subject_name || h.recipient_display) && h.consent_status === "pending" ? " · رضایت در انتظار تأیید" : ""}</small></div></div>
        <div className="admin-honor-actions">
          {h.document_preview_url && <a href={h.document_preview_url} target="_blank" rel="noreferrer" className="button button-quiet">مشاهده مدرک</a>}
          {h.subject_kind !== "team" && <button type="button" disabled={busy === h.id} onClick={() => editHonor(h)}>ویرایش</button>}
          <button type="button" className="button button-quiet" disabled={busy === h.id} onClick={() => void archiveHonor(h)}>بایگانی</button>
          {(h.subject_name || h.recipient_display || h.consent_status === "revoked") && (h.consent_status === "pending" || h.consent_status === "revoked") && <button type="button" disabled={busy === h.id} onClick={() => void confirmConsent(h)}>ثبت یا تأیید مجدد رضایت</button>}
          {h.minor_subject && !h.guardian_consent_confirmed && <button type="button" disabled={busy === h.id} onClick={() => void confirmConsent(h)}>تأیید رضایت سرپرست</button>}
          <button type="button" disabled={busy === h.id} onClick={() => void toggle(h)}>{busy === h.id ? "در حال ثبت…" : h.is_public ? "لغو انتشار" : "تأیید و انتشار"}</button>
        </div>
      </article>)}
    </section>
  </main>;
}
