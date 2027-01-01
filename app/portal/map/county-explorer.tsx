"use client";
import {useMemo,useState} from "react";
type Item={id:string;name:string;kind:string;sport:string|null;county:string|null;address:string|null;description:string|null};
type EventRow={id:string;title:string;location:string|null;date:string};
export default function CountyExplorer({counties,items,events}:{counties:string[];items:Item[];events:EventRow[]}){
 const [selected,setSelected]=useState(counties[0]??"");
 const filtered=useMemo(()=>items.filter(x=>x.county===selected),[items,selected]);
 const localEvents=useMemo(()=>events.filter(x=>x.location?.includes(selected)),[events,selected]);
 return <section className="legacy-county-explorer">
  <div className="legacy-county-selector" role="group" aria-label="انتخاب شهرستان">{counties.map((name,i)=><button key={name} type="button" aria-pressed={selected===name} className={selected===name?"is-active":""} onClick={()=>setSelected(name)}><small>{String(i+1).padStart(2,"0")}</small>{name}</button>)}</div>
  <div className="legacy-panel"><div className="legacy-panel-heading"><div><span className="legacy-eyebrow">SELECTED COUNTY</span><h2>{selected||"شهرستان انتخاب نشده"}</h2></div><span className="legacy-icon">⌖</span></div>
   <div className="legacy-county-summary"><strong>{filtered.length.toLocaleString("fa-IR")}</strong><span>مجموع باشگاه‌ها و مراکز منتشرشده</span><strong>{localEvents.length.toLocaleString("fa-IR")}</strong><span>رویداد قابل مشاهده</span></div>
   <div className="legacy-county-results">{filtered.length?filtered.map(x=><article key={x.id}><strong>{x.name}</strong><small>{x.kind} {x.sport? "· "+x.sport:""}</small>{x.address&&<p>{x.address}</p>}{x.description&&<p>{x.description}</p>}</article>):<p>برای این شهرستان هنوز باشگاه یا مرکز عمومیِ منتشرشده‌ای ثبت نشده است.</p>}</div>
   <h3>رویدادهای منطقه</h3>{localEvents.length?localEvents.map(e=><p key={e.id}>{e.title} · {e.date}</p>):<p>رویداد عمومیِ مرتبط با این شهرستان پیدا نشد.</p>}
  </div>
 </section>;
}
