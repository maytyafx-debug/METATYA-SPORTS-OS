"use client";

import { useState } from "react";
import type { CoreModule } from "@/lib/sports-os/core-registry";

type Props = {
  tenantId: string;
  modules: CoreModule[];
  enabledKeys: string[];
  canManage: boolean;
};

export default function CoreModuleControls({ tenantId, modules, enabledKeys, canManage }: Props) {
  const [enabled, setEnabled] = useState<string[]>(enabledKeys);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function setModule(moduleKey: string, nextEnabled: boolean) {
    if (!canManage || busy) return;
    setBusy(moduleKey);
    setMessage("");
    try {
      const response = await fetch("/api/core/modules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, moduleKey, enabled: nextEnabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "ذخیره تغییرات ناموفق بود.");
      setEnabled((current) => nextEnabled
        ? [...current.filter((key) => key !== moduleKey), moduleKey]
        : current.filter((key) => key !== moduleKey));
      setMessage("وضعیت ماژول با موفقیت ذخیره شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "خطای نامشخص در ذخیره‌سازی.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-200">کنترل دسترسی ماژول‌های این سازمان</h4>
        {!canManage && <span className="text-xs text-slate-500">فقط مالک و مدیر امکان تغییر دارند.</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {modules.map((module) => {
          const isEnabled = enabled.includes(module.id);
          return (
            <label key={module.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{module.title}</span>
                <span className="block text-[10px] text-slate-500" dir="ltr">{module.id}</span>
              </span>
              <input
                type="checkbox"
                checked={isEnabled}
                disabled={!canManage || busy !== null}
                onChange={(event) => void setModule(module.id, event.target.checked)}
                className="h-5 w-5 accent-[#00ff9d] disabled:opacity-40"
                aria-label={`فعال‌سازی ${module.title}`}
              />
            </label>
          );
        })}
      </div>
      {busy && <p role="status" className="text-xs text-slate-400">در حال ذخیره تغییر...</p>}
      {message && <p role="status" className="text-xs text-slate-300">{message}</p>}
    </div>
  );
}
