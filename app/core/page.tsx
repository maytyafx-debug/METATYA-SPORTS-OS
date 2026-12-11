import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { coreModules, sportDomains } from "@/lib/sports-os/core-registry";
import { sportModuleBlueprints } from "@/lib/sports-os/module-blueprints";
import CoreModuleControls from "./module-controls";

type Tenant = { id: string; name: string; slug: string; status: string };
type Membership = { tenant_id: string; role: string; sports_tenants: Tenant | Tenant[] | null };

const countTables = [
  { table: "sports_members", label: "پرونده اعضا" },
  { table: "sports_events", label: "رویدادها" },
  { table: "sports_hall_of_fame", label: "افتخارات" },
  { table: "sports_competition_registrations", label: "ثبت‌نام مسابقات" },
] as const;

const statusLabel = (status: string) =>
  status === "active" ? "فعال" : status === "suspended" ? "تعلیق‌شده" : "بایگانی";

export default async function SportsCorePage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fcore");

  const { data: memberships, error: membershipError } = await supabase
    .from("sports_tenant_memberships")
    .select("tenant_id, role, sports_tenants!inner(id,name,slug,status)")
    .eq("user_id", user.id)
    .eq("status", "active");

  const activeMemberships = (memberships ?? []) as unknown as Membership[];
  const tenants = activeMemberships
    .map((item) => Array.isArray(item.sports_tenants) ? item.sports_tenants[0] : item.sports_tenants)
    .filter((tenant): tenant is Tenant => Boolean(tenant));

  const tenantSnapshots = await Promise.all(tenants.map(async (tenant) => {
    const [moduleResult, ...counts] = await Promise.all([
      supabase.from("sports_tenant_modules").select("module_key,enabled").eq("tenant_id", tenant.id),
      ...countTables.map(({ table }) =>
        supabase.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id)
      ),
    ]);
    return {
      tenant,
      enabledModules: (moduleResult.data ?? []).filter((item) => item.enabled).length,
      configuredModules: moduleResult.data?.length ?? 0,
      enabledModuleKeys: (moduleResult.data ?? []).filter((item) => item.enabled).map((item) => item.module_key as string),
      role: activeMemberships.find((item) => item.tenant_id === tenant.id)?.role ?? "",
      moduleError: Boolean(moduleResult.error),
      counts: countTables.map((item, index) => ({
        label: item.label,
        count: counts[index]?.count ?? null,
        error: Boolean(counts[index]?.error),
      })),
    };
  }));

  return (
    <main dir="rtl" className="min-h-screen bg-[#070b12] text-white">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[.04] p-5">
          <div><p className="text-xs font-bold tracking-[.25em] text-[#00ff9d]">METATYA SPORTS OPERATING SYSTEM</p><h1 className="mt-2 text-2xl font-black">کنسول هسته مرکزی</h1><p className="mt-1 text-sm text-slate-400">وضعیت زنده سازمان‌ها و سرویس‌های متصل به پایگاه داده</p></div>
          <nav className="flex flex-wrap gap-2 text-sm"><Link className="rounded-lg border border-white/15 px-4 py-2" href="/admin">پنل مدیریت</Link><Link className="rounded-lg border border-white/15 px-4 py-2" href="/portal">پورتال عمومی</Link></nav>
        </header>

        <section className="mt-7 grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">سازمان‌های قابل دسترس حساب</p><p className="mt-3 text-3xl font-black text-[#00ff9d]">{membershipError ? "—" : tenants.length}</p></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">ماژول‌های تعریف‌شده در هسته</p><p className="mt-3 text-3xl font-black">{coreModules.length}</p></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">دامنه‌های ورزشی طراحی‌شده</p><p className="mt-3 text-3xl font-black">{sportDomains.length}</p></article>
        </section>

        <section className="mt-10">
          <div className="mb-5"><p className="text-xs font-bold tracking-[.2em] text-[#00ff9d]">LIVE TENANT DATA</p><h2 className="mt-2 text-xl font-extrabold">سازمان‌ها و وضعیت واقعی داده‌ها</h2></div>
          {membershipError ? <p className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-200">خواندن عضویت‌ها ناموفق بود؛ دسترسی یا سیاست امنیتی دیتابیس باید بررسی شود.</p> : tenantSnapshots.length === 0 ? <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">برای این حساب عضویت فعال سازمانی پیدا نشد. هیچ سازمان یا دادهٔ آزمایشی ساخته نشده است.</p> : (
            <div className="grid gap-4 lg:grid-cols-2">{tenantSnapshots.map((snapshot) => <article key={snapshot.tenant.id} className="rounded-2xl border border-white/10 bg-white/[.04] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-extrabold">{snapshot.tenant.name}</h3><p className="mt-1 text-xs text-slate-400" dir="ltr">{snapshot.tenant.slug}</p></div><span className="rounded-full border border-[#00ff9d]/30 px-3 py-1 text-xs text-[#00ff9d]">{statusLabel(snapshot.tenant.status)}</span></div>
              <p className="mt-3 text-xs text-slate-400">نقش حساب: {activeMemberships.find((item) => item.tenant_id === snapshot.tenant.id)?.role ?? "نامشخص"}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">{snapshot.counts.map((item) => <div key={item.label} className="rounded-xl bg-black/20 p-3"><p className="text-xs text-slate-400">{item.label}</p><p className="mt-1 text-xl font-bold">{item.error || item.count === null ? "—" : item.count}</p></div>)}</div>
              <p className="mt-4 text-xs text-slate-400">{snapshot.moduleError ? "وضعیت کنترل ماژول‌ها قابل خواندن نیست." : `ماژول‌های فعال‌شده برای این سازمان: ${snapshot.enabledModules} از ${snapshot.configuredModules} مورد ثبت‌شده`}</p>
              <p className="mt-2 text-[11px] text-amber-200/80">فعال بودن یک کلید ماژول به‌تنهایی اثبات عملیاتی بودن گردش‌کار آن نیست.</p>
              {!snapshot.moduleError && <CoreModuleControls tenantId={snapshot.tenant.id} modules={coreModules} enabledKeys={snapshot.enabledModuleKeys} canManage={["owner", "admin"].includes(snapshot.role)} />}
            </article>)}</div>
          )}
        </section>

        <section className="mt-10">
          <div className="mb-5"><p className="text-xs font-bold tracking-[.2em] text-[#00ff9d]">CORE CAPABILITIES</p><h2 className="mt-2 text-xl font-extrabold">۱۵ قابلیت مرکزی</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{coreModules.map((module) => <article key={module.id} className="rounded-xl border border-white/10 bg-white/[.035] p-4"><h3 className="font-bold">{module.title}</h3><p className="mt-1 text-[10px] font-semibold tracking-wide text-[#00ff9d]/80" dir="ltr">{module.englishTitle}</p><p className="mt-2 text-xs leading-6 text-slate-400">{module.description}</p><p className="mt-2 text-[11px] text-amber-200">وضعیت عملیاتی: نیازمند آزمون سرتاسری</p></article>)}</div>
        </section>

        <section className="mt-10">
          <div className="mb-5"><p className="text-xs font-bold tracking-[.2em] text-[#00ff9d]">SPORT DOMAIN BLUEPRINTS</p><h2 className="mt-2 text-xl font-extrabold">تعریف عملیاتی ۱۸ زیرسیستم ورزشی</h2><p className="mt-2 text-sm leading-7 text-slate-400">این قراردادها محدوده داده، گردش‌کار، اتصال‌ها و معیار پذیرش هر زیرسیستم را مشخص می‌کنند. تعریف‌شدن به معنی پیاده‌سازی یا فعال‌بودن قابلیت نیست.</p></div>
          <div className="grid gap-4 lg:grid-cols-2">
            {sportModuleBlueprints.map((module) => <article key={module.id} id={module.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">{module.title}</h3><span className="rounded-full border border-amber-300/25 px-2 py-1 text-[10px] text-amber-200">قرارداد تعریف‌شده · پیاده‌سازی تأییدنشده</span></div>
              <p className="mt-2 text-sm leading-7 text-slate-400">{module.purpose}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div><h4 className="text-xs font-bold text-[#00ff9d]">داده‌ها و پرونده‌ها</h4><ul className="mt-2 list-disc space-y-1 pr-4 text-xs leading-6 text-slate-300">{module.records.map((item) => <li key={item}>{item}</li>)}</ul></div>
                <div><h4 className="text-xs font-bold text-[#00ff9d]">گردش‌کار پایه</h4><ol className="mt-2 list-decimal space-y-1 pr-4 text-xs leading-6 text-slate-300">{module.workflow.map((item) => <li key={item}>{item}</li>)}</ol></div>
              </div>
              <div className="mt-4"><h4 className="text-xs font-bold text-[#00ff9d]">اتصال به زیرسیستم‌ها</h4><p className="mt-1 text-xs leading-6 text-slate-300">{module.integrations.join(" · ")}</p></div>
              <div className="mt-4 border-t border-white/10 pt-3"><h4 className="text-xs font-bold text-slate-200">معیار پذیرش پیش از اعلام عملیاتی</h4><ul className="mt-2 list-disc space-y-1 pr-4 text-xs leading-6 text-slate-400">{module.acceptance.map((item) => <li key={item}>{item}</li>)}</ul></div>
            </article>)}
          </div>
        </section>
        <footer className="mt-10 border-t border-white/10 py-5 text-xs text-slate-500">METATYA SPORTS OS · داده‌ها از Supabase و بر اساس عضویت حساب جاری خوانده می‌شوند.</footer>
      </div>
    </main>
  );
}
