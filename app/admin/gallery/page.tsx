"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Membership = { tenant_id: string; role: string; sports_tenants: { name: string; status: string } | null };
type EventRow = { id: string; title: string; event_date: string; location: string | null; is_public: boolean; status: string };
type GallerySection = "important-event" | "competition" | "results";
type MediaRow = { id: string; event_id: string; storage_path: string; gallery_section: GallerySection; caption: string | null; event_description: string | null; caption_position: "below" | "overlay-top" | "overlay-center" | "overlay-bottom"; alt_text: string; is_public: boolean; created_at: string };

export default function SportsGalleryAdminPage() {
  const [memberships,setMemberships]=useState<Membership[]>([]);
  const [tenantId,setTenantId]=useState("");
  const [userId,setUserId]=useState("");
  const [events,setEvents]=useState<EventRow[]>([]);
  const [media,setMedia]=useState<MediaRow[]>([]);
  const [eventId,setEventId]=useState("");
  const [gallerySection,setGallerySection]=useState<GallerySection>("competition");
  const [caption,setCaption]=useState("");
  const [eventDescription,setEventDescription]=useState("");
  const [captionPosition,setCaptionPosition]=useState<MediaRow["caption_position"]>("below");
  const [altText,setAltText]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);

  const load = useCallback(async (id:string) => {
    const s=createSupabaseBrowserClient();
    const [{data:eventRows,error:eventError},{data:mediaRows,error:mediaError}]=await Promise.all([
      s.from("sports_events").select("id,title,event_date,location,is_public,status").eq("tenant_id",id).order("event_date",{ascending:false}),
      s.from("sports_event_media").select("id,event_id,storage_path,gallery_section,caption,event_description,caption_position,alt_text,is_public,created_at").eq("tenant_id",id).order("created_at",{ascending:false}),
    ]);
    if(eventError||mediaError) throw new Error("دریافت مسابقات یا تصاویر ناموفق بود.");
    setEvents((eventRows??[]) as EventRow[]);
    setMedia((mediaRows??[]) as MediaRow[]);
  },[]);

  useEffect(()=>{
    let active=true;
    void (async()=>{
      const s=createSupabaseBrowserClient();
      const {data:{user}}=await s.auth.getUser();
      if(!user){window.location.href="/login";return;}
      const {data,error}=await s.from("sports_tenant_memberships")
        .select("tenant_id,role,sports_tenants!inner(name,status)")
        .eq("user_id",user.id).eq("status","active").eq("sports_tenants.status","active")
        .in("role",["owner","admin"]);
      if(error||!data?.length){if(active)setMessage("دسترسی مدیر یا مالک سازمان فعال پیدا نشد.");return;}
      const rows=data as unknown as Membership[];
      if(!active)return;
      setUserId(user.id);setMemberships(rows);
      let remembered="";try{remembered=window.localStorage.getItem("metatya:sports-os:last-tenant:"+user.id)??"";}catch{}
      const selected=rows.find(x=>x.tenant_id===remembered)??(rows.length===1?rows[0]:null);
      if(selected)setTenantId(selected.tenant_id);
      else setMessage("سازمان فعال را انتخاب کنید.");
    })();
    return()=>{active=false;};
  },[]);

  useEffect(()=>{if(!tenantId)return;void load(tenantId).catch(e=>setMessage(e instanceof Error?e.message:"بارگذاری ناموفق بود."));},[tenantId,load]);

  async function upload() {
    if(!file||!eventId||!altText.trim()){setMessage("مسابقه، تصویر و متن جایگزین تصویر الزامی است.");return;}
    if(!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)||file.size>8*1024*1024){setMessage("فقط تصویر JPG، PNG، WEBP یا AVIF تا حجم ۸ مگابایت مجاز است.");return;}
    const event=events.find(x=>x.id===eventId);
    if(!event||!event.is_public||event.status==="cancelled"||(gallerySection==="results"&&event.status!=="completed")){setMessage(gallerySection==="results"?"تصویر نتایج فقط به مسابقه تکمیل‌شده و منتشرشده متصل می‌شود.":"تصویر فقط به رویداد عمومیِ لغونشده متصل می‌شود.");return;}
    setBusy(true);setMessage("");
    const s=createSupabaseBrowserClient();
    const ext=file.name.split(".").pop()?.toLowerCase()||"jpg";
    const path=tenantId+"/"+eventId+"/"+crypto.randomUUID()+"."+ext;
    try{
      const {error:uploadError}=await s.storage.from("sports-event-gallery").upload(path,file,{upsert:false,contentType:file.type});
      if(uploadError)throw uploadError;
      const {error:insertError}=await s.from("sports_event_media").insert({
        tenant_id:tenantId,event_id:eventId,storage_path:path,gallery_section:gallerySection,caption:caption.trim()||null,
        event_description:eventDescription.trim()||null,caption_position:captionPosition,
        alt_text:altText.trim(),is_public:true,created_by:userId,published_at:new Date().toISOString()
      });
      if(insertError){await s.storage.from("sports-event-gallery").remove([path]);throw insertError;}
      setCaption("");setEventDescription("");setCaptionPosition("below");setAltText("");setFile(null);setEventId("");setGallerySection("competition");
      const picker=document.getElementById("gallery-file") as HTMLInputElement|null;if(picker)picker.value="";
      await load(tenantId);setMessage("تصویر با موفقیت در گالری رسمی منتشر شد.");
    }catch(e){setMessage(e instanceof Error?e.message:"بارگذاری تصویر ناموفق بود.");}
    finally{setBusy(false);}
  }

  async function remove(item:MediaRow){
    if(!window.confirm("این تصویر از گالری عمومی حذف شود؟"))return;
    setBusy(true);setMessage("");
    const s=createSupabaseBrowserClient();
    const {error:rowError}=await s.from("sports_event_media").delete().eq("id",item.id).eq("tenant_id",tenantId);
    if(rowError){setMessage("حذف سابقه تصویر ناموفق بود.");setBusy(false);return;}
    const {error:fileError}=await s.storage.from("sports-event-gallery").remove([item.storage_path]);
    await load(tenantId);
    setMessage(fileError?"رکورد گالری حذف شد؛ پاک‌سازی فایل ذخیره‌سازی نیازمند بررسی مدیر فنی است.":"تصویر از گالری حذف شد.");
    setBusy(false);
  }

  const eligibleEvents=events.filter(e=>e.is_public&&e.status!=="cancelled"&&(gallerySection!=="results"||e.status==="completed"));
  return <main className="content-area" style={{maxWidth:1120,margin:"0 auto",padding:24}}>
    <header className="section-heading"><div><span className="eyebrow">METATYA SPORTS OS · EVENT GALLERY</span><h1>مدیریت گالری تصاویر</h1><p>بارگذاری تصاویر رویدادهای مهم، مسابقات و نتایج رسمی</p></div><Link className="button button-quiet" href="/admin">بازگشت به داشبورد</Link></header>
    {memberships.length>1&&<label>سازمان فعال<select value={tenantId} onChange={e=>setTenantId(e.target.value)}><option value="">انتخاب سازمان</option>{memberships.map(m=><option key={m.tenant_id} value={m.tenant_id}>{m.sports_tenants?.name??"سازمان"}</option>)}</select></label>}
    {message&&<p role="status" className="module-note">{message}</p>}
    <section className="content-panel"><h2>افزودن تصویر رسمی</h2>
      <div className="form-grid">
        <label>بخش گالری<select value={gallerySection} onChange={e=>{setGallerySection(e.target.value as GallerySection);setEventId("");}}><option value="important-event">رویدادهای مهم</option><option value="competition">تصاویر مسابقات</option><option value="results">تصاویر نتایج مسابقات</option></select></label>
        <label>{gallerySection==="results"?"مسابقه تکمیل‌شده":"رویداد عمومی"}<select value={eventId} onChange={e=>setEventId(e.target.value)}><option value="">انتخاب رویداد / مسابقه</option>{eligibleEvents.map(e=><option key={e.id} value={e.id}>{e.title} · {new Date(e.event_date).toLocaleDateString("fa-IR")}</option>)}</select></label>
        <label>عنوان تصویر<input value={caption} onChange={e=>setCaption(e.target.value)} maxLength={500} placeholder="مثلاً اهدای مدال قهرمانان"/></label>
        <label className="form-span">متن معرفی رویداد (اختیاری)<textarea rows={3} value={eventDescription} onChange={e=>setEventDescription(e.target.value)} maxLength={1200} placeholder="شرح کوتاه رویداد، نتایج مهم یا معرفی مراسم…"/></label>
        <label>محل نمایش عنوان روی تصویر<select value={captionPosition} onChange={e=>setCaptionPosition(e.target.value as MediaRow["caption_position"])}><option value="below">زیر تصویر</option><option value="overlay-top">روی تصویر · بالا</option><option value="overlay-center">روی تصویر · وسط</option><option value="overlay-bottom">روی تصویر · پایین</option></select></label>
        <label className="form-span">متن جایگزین تصویر (برای دسترس‌پذیری)<input required value={altText} onChange={e=>setAltText(e.target.value)} maxLength={240} placeholder="شرح کوتاه و واقعی محتوای تصویر"/></label>
        <label className="form-span">انتخاب تصویر<input id="gallery-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setFile(e.target.files?.[0]??null)}/><small>JPG، PNG، WEBP یا AVIF · حداکثر ۸ مگابایت</small></label>
        <div className="form-actions form-span"><button className="button button-primary" disabled={busy||!tenantId} onClick={()=>void upload()}>{busy?"در حال انجام…":"بارگذاری و انتشار تصویر"}</button></div>
      </div>
      {eligibleEvents.length===0&&<p className="public-feed-muted">رویداد عمومیِ قابل انتخابی برای این دسته وجود ندارد.</p>}
    </section>
    <section className="content-panel"><h2>تصاویر ثبت‌شده ({media.length})</h2>
      {media.length===0?<p>هنوز تصویری در گالری این سازمان ثبت نشده است.</p>:<div className="table-wrap"><table><thead><tr><th>بخش</th><th>مسابقه / رویداد</th><th>توضیح تصویر</th><th>وضعیت انتشار</th><th>عملیات</th></tr></thead><tbody>{media.map(item=><tr key={item.id}><td>{item.gallery_section==="important-event"?"رویدادهای مهم":item.gallery_section==="results"?"نتایج مسابقات":"تصاویر مسابقات"}</td><td>{events.find(e=>e.id===item.event_id)?.title??"مسابقه"}</td><td>{item.caption||item.alt_text}{item.event_description&&<small> · {item.event_description}</small>}</td><td>{item.is_public?"منتشرشده":"پیش‌نویس"}</td><td><button className="button button-quiet" disabled={busy} onClick={()=>void remove(item)}>حذف از گالری</button></td></tr>)}</tbody></table></div>}
    </section>
  </main>;
}
