"use client";

import { useEffect, useState } from "react";

type SportOption = { id: string; code: string; name_fa: string; name_en: string; kind: string };
export default function SportCatalogueField({
  tenantId, value, onChange, publicMode = false,
}: {
  tenantId?: string;
  value: string;
  onChange: (id: string, name: string) => void;
  publicMode?: boolean;
}) {
  const [options, setOptions] = useState<SportOption[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const path = publicMode ? "/api/public/sports-catalogue" : "/api/sports/catalogue";
    fetch(path, {
      cache: "no-store",
      headers: !publicMode && tenantId ? { "x-tenant-id": tenantId } : {},
    }).then(async response => {
      const payload = await response.json() as { catalogue?: SportOption[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "دریافت فهرست مرجع رشته‌ها ناموفق بود.");
      if (active) setOptions((payload.catalogue ?? []).filter(item => item.kind === "sport"));
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "فهرست مرجع رشته‌ها در دسترس نیست.");
    });
    return () => { active = false; };
  }, [tenantId, publicMode]);
  return <label className="field">
    <span>انتخاب رشته از فهرست مرجع (اختیاری)</span>
    <select value={value} onChange={event => {
      const id = event.target.value;
      const selected = options.find(item => item.id === id);
      onChange(id, selected?.name_fa ?? "");
    }}>
      <option value="">سایر / متن آزاد</option>
      {options.map(item => <option key={item.id} value={item.id}>{item.name_fa}</option>)}
    </select>
    {message && <small>{message}</small>}
  </label>;
}
