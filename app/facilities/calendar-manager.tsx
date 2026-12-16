"use client";

import { FormEvent, useEffect, useState } from "react";
import { formatSportsDateTime, fromSportsDateTimeLocal } from "@/lib/sports/date-time";

type Facility = { id: string; name: string };
type DayHours = { day_of_week: number; opens_at: string; closes_at: string; is_closed: boolean };
type Block = { id: string; block_type: "maintenance" | "closure" | "private_event"; starts_at: string; ends_at: string; reason: string | null; status: "active" | "cancelled" };
const DAYS = [
  { day: 6, label: "شنبه" }, { day: 0, label: "یکشنبه" }, { day: 1, label: "دوشنبه" },
  { day: 2, label: "سه‌شنبه" }, { day: 3, label: "چهارشنبه" }, { day: 4, label: "پنجشنبه" },
  { day: 5, label: "جمعه" },
];
const emptyHours = (): DayHours[] => DAYS.map(d => ({ day_of_week: d.day, opens_at: "08:00", closes_at: "20:00", is_closed: false }));

export default function FacilityCalendarManager({ tenantId, facilities }: { tenantId: string; facilities: Facility[] }) {
  const [facilityId, setFacilityId] = useState("");
  const [hours, setHours] = useState<DayHours[]>(emptyHours);
  const [configured, setConfigured] = useState(false);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [blockType, setBlockType] = useState<Block["block_type"]>("maintenance");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!facilityId && facilities.length) setFacilityId(facilities[0].id);
  }, [facilities, facilityId]);

  async function request(method: string, body?: unknown, query = "") {
    const response = await fetch("/api/sports/facility-calendar" + query, {
      method, cache: "no-store",
      headers: { "x-tenant-id": tenantId, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "عملیات تقویم ناموفق بود.");
    return payload;
  }

  async function load() {
    if (!facilityId) return;
    const data = await request("GET", undefined, "?facility_id=" + encodeURIComponent(facilityId));
    const saved = (data.hours ?? []) as Array<{ day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean }>;
    setConfigured(saved.length === 7);
    const byDay = new Map(saved.map(item => [item.day_of_week, item]));
    setHours(DAYS.map(d => {
      const item = byDay.get(d.day);
      return item ? { day_of_week: d.day, opens_at: item.opens_at?.slice(0, 5) ?? "08:00", closes_at: item.closes_at?.slice(0, 5) ?? "20:00", is_closed: item.is_closed } : { day_of_week: d.day, opens_at: "08:00", closes_at: "20:00", is_closed: false };
    }));
    setBlocks(data.blocks ?? []);
  }

  useEffect(() => {
    if (facilityId) void load().catch(e => setMessage(e instanceof Error ? e.message : "دریافت تقویم ناموفق بود."));
  }, [facilityId, tenantId]);

  function updateDay(day: number, patch: Partial<DayHours>) {
    setHours(current => current.map(item => item.day_of_week === day ? { ...item, ...patch } : item));
  }

  async function saveHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await request("PUT", { facility_id: facilityId, hours });
      setConfigured(true); await load(); setMessage("ساعات کاری هفتگی ذخیره شد؛ تأیید رزروها اکنون بر اساس این ساعات کنترل می‌شود.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "ذخیره ساعات کاری ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function addBlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const startsAtIso = fromSportsDateTimeLocal(startsAt);
      const endsAtIso = fromSportsDateTimeLocal(endsAt);
      if (!startsAtIso || !endsAtIso) throw new Error("بازه زمانی معتبر نیست.");
      await request("POST", { facility_id: facilityId, block_type: blockType, starts_at: startsAtIso, ends_at: endsAtIso, reason });
      setStartsAt(""); setEndsAt(""); setReason(""); await load(); setMessage("بازه تعطیلی یا تعمیرات ثبت شد و در دسترس‌بودن عمومی نیز لحاظ می‌شود.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "ثبت بازه ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function cancelBlock(id: string) {
    setBusy(true); setMessage("");
    try { await request("PATCH", { id }); await load(); setMessage("بازه مسدودسازی لغو شد."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "لغو بازه ناموفق بود."); }
    finally { setBusy(false); }
  }

  if (!facilities.length) return null;
  return <section className="content-panel">
    <h2>ساعات کاری و تقویم عملیاتی</h2>
    <p className="module-note">منطقه زمانی پیش‌فرض اماکن استان: Asia/Tehran. ساعات ثبت‌نشده به‌معنی محدودیت زمانی تعریف‌نشده است؛ برای کنترل دقیق تأیید رزرو، برنامه هفتگی را ذخیره کنید.</p>
    <label className="field"><span>انتخاب مکان</span><select value={facilityId} onChange={e => setFacilityId(e.target.value)}>{facilities.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    {!configured && <div className="notice">برای این مکان هنوز برنامه هفتگی کامل ثبت نشده است. الگوی زیر فقط پیش‌نویس است و تا زمان ذخیره، هیچ ساعتی اعمال نمی‌شود.</div>}
    <form className="form-grid" onSubmit={saveHours}>
      {DAYS.map(d => {
        const item = hours.find(h => h.day_of_week === d.day)!;
        return <div className="field" key={d.day}>
          <span>{d.label}</span>
          <label><input type="checkbox" checked={item.is_closed} onChange={e => updateDay(d.day, { is_closed: e.target.checked })}/> تعطیل</label>
          <div className="form-grid">
            <label className="field"><span>از ساعت</span><input type="time" disabled={item.is_closed} required={!item.is_closed} value={item.opens_at} onChange={e => updateDay(d.day, { opens_at: e.target.value })}/></label>
            <label className="field"><span>تا ساعت</span><input type="time" disabled={item.is_closed} required={!item.is_closed} value={item.closes_at} onChange={e => updateDay(d.day, { closes_at: e.target.value })}/></label>
          </div>
        </div>;
      })}
      <div className="form-actions"><button className="button button-primary" disabled={busy}>ذخیره برنامه هفتگی</button></div>
    </form>
    <div className="divider"></div>
    <h3>تعطیلی، تعمیرات و بازه‌های غیرقابل رزرو</h3>
    <form className="form-grid" onSubmit={addBlock}>
      <label className="field"><span>نوع بازه</span><select value={blockType} onChange={e => setBlockType(e.target.value as Block["block_type"])}><option value="maintenance">تعمیرات و نگهداری</option><option value="closure">تعطیلی</option><option value="private_event">برنامه داخلی</option></select></label>
      <label className="field"><span>شروع</span><input type="datetime-local" required value={startsAt} onChange={e => setStartsAt(e.target.value)}/></label>
      <label className="field"><span>پایان</span><input type="datetime-local" required value={endsAt} onChange={e => setEndsAt(e.target.value)}/></label>
      <label className="field"><span>توضیح داخلی (اختیاری)</span><input maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>
      <div className="form-actions"><button className="button button-primary" disabled={busy}>ثبت بازه مسدود</button></div>
    </form>
    <div className="table-wrap"><table><thead><tr><th>نوع</th><th>شروع</th><th>پایان</th><th>توضیح داخلی</th><th>وضعیت</th><th>اقدام</th></tr></thead><tbody>
      {blocks.map(b => <tr key={b.id}><td>{({maintenance:"تعمیرات",closure:"تعطیلی",private_event:"برنامه داخلی"})[b.block_type]}</td><td>{formatSportsDateTime(b.starts_at)}</td><td>{formatSportsDateTime(b.ends_at)}</td><td>{b.reason || "—"}</td><td>{b.status === "active" ? "فعال" : "لغوشده"}</td><td>{b.status === "active" ? <button type="button" className="button button-quiet" disabled={busy} onClick={() => void cancelBlock(b.id)}>لغو بازه</button> : "—"}</td></tr>)}
      {!blocks.length && <tr><td colSpan={6} className="empty-cell">بازه‌ای ثبت نشده است.</td></tr>}
    </tbody></table></div>
    {message && <div className="notice" role="status">{message}</div>}
  </section>;
}
