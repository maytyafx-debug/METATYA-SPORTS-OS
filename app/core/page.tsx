import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { coreModules, sportDomains } from "@/lib/sports-os/core-registry";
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
    const [specialistResult, capabilityResult, ...counts] = await Promise.all([
      supabase.from("sports_tenant_modules").select("module_key,enabled").eq("tenant_id", tenant.id),
      supabase.from("sports_tenant_core_capabilities").select("capability_key,enabled").eq("tenant_id", tenant.id),
      ...countTables.map(({ table }) =>
        supabase.from(table).select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id)
      ),
    ]);
    const role = activeMemberships.find((item) => item.tenant_id === tenant.id)?.role ?? "";
    return {
      tenant,
      specialistCount: specialistResult.data?.filter((item) => item.enabled).length ?? 0,
      specialistConfigured: specialistResult.data?.length ?? 0,
      specialistError: Boolean(specialistResult.error),
      capabilityKeys: capabilityResult.data?.filter((item) => item.enabled).map((item) => item.capability_key as string) ?? [],
      capabilityError: Boolean(capabilityResult.error),
      role,
      counts: countTables.map((item, index) => ({
        label: item.label, count: counts[index]?.count ?? null, error: Boolean(counts[index]?.error),
      })),
    };
  }));

  return (
    <main dir="rtl" className="min-h-screen bg-[#070b12] text-white">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[.04] p-5">
          <div><p className="text-xs font-bold tracking-[.25em] text-[#00ff9d]">METATYA SPORTS OPERATING SYSTEM</p><h1 className="mt-2 text-2xl font-black">کنسول هسته مرکزی</h1><p className="mt-1 text-sm text-slate-400">نمای مستقل قابلیت‌های مرکزی و ماژول‌های تخصصی سازمان‌ها</p></div>
          <nav className="flex flex-wrap gap-2 text-sm"><Link className="rounded-lg border border-[#00ff9d]/40 px-4 py-2 text-[#00ff9d]" href="/platform">اکوسیستم METATYA</Link><Link className="rounded-lg border border-white/15 px-4 py-2" href="/admin">پنل مدیریت</Link><Link className="rounded-lg border border-white/15 px-4 py-2" href="/portal">پورتال تیراندازی ایلام</Link><Link className="rounded-lg border border-white/15 px-4 py-2" href="/volleyball">سامانه والیبال</Link><Link className="rounded-lg border border-white/15 px-4 py-2" href="/football/dashboard">مدیریت فوتبال</Link></nav>
        </header>

        <section className="mt-7 grid gap-4 lg:grid-cols-3">
          <article className="rounded-2xl border border-[#00ff9d]/30 bg-[#00ff9d]/[.05] p-5"><p className="text-xs font-bold tracking-widest text-[#00ff9d]">ILAM · SHOOTING</p><h2 className="mt-2 text-lg font-extrabold">هیئت تیراندازی استان ایلام</h2><p className="mt-2 text-sm leading-6 text-slate-400">پورتال عمومی و خدمات هیئت در مسیر مستقل خود.</p><Link className="mt-4 inline-block text-sm font-bold text-[#00ff9d]" href="/portal">ورود به پورتال ←</Link></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-xs font-bold tracking-widest text-[#00ff9d]">FOOTBALL</p><h2 className="mt-2 text-lg font-extrabold">هیئت فوتبال</h2><p className="mt-2 text-sm leading-6 text-slate-400">به‌عنوان دامنه مستقل در نقشه محصول ثبت شده؛ مسیر عمومی و اتصال عملیاتی آن هنوز در این صفحه تأیید نشده است.</p><span className="mt-4 inline-block text-xs text-amber-200">اتصال: تأییدنشده</span></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-xs font-bold tracking-widest text-[#00ff9d]">METATYA ECOSYSTEM</p><h2 className="mt-2 text-lg font-extrabold">اتصال به اکوسیستم متاتیا</h2><p className="mt-2 text-sm leading-6 text-slate-400">پیوند ناوبری به درگاه پلتفرم متاتیا؛ احراز هویت یکپارچه و SSO بین دو محصول هنوز نیازمند پیکربندی و آزمون است.</p><Link className="mt-4 inline-block text-sm font-bold text-[#00ff9d]" href="/platform">رفتن به پلتفرم METATYA ←</Link></article>
        </section>

        <section className="mt-7 grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">سازمان‌های قابل دسترس حساب</p><p className="mt-3 text-3xl font-black text-[#00ff9d]">{membershipError ? "—" : tenants.length}</p></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">قابلیت‌های تعریف‌شده در هسته</p><p className="mt-3 text-3xl font-black">{coreModules.length}</p></article>
          <article className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-slate-400">دامنه‌های ورزشی طراحی‌شده</p><p className="mt-3 text-3xl font-black">{sportDomains.length}</p></article>
        </section>

        <section className="mt-10">
          <div className="mb-5"><p className="text-xs font-bold tracking-[.2em] text-[#00ff9d]">TENANT REGISTRIES</p><h2 className="mt-2 text-xl font-extrabold">سازمان‌ها و وضعیت ثبت‌شده</h2></div>
          {membershipError ? <p className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-200">خواندن عضویت‌ها ناموفق بود؛ دسترسی یا سیاست امنیتی دیتابیس باید بررسی شود.</p> : tenantSnapshots.length === 0 ? <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">برای این حساب عضویت فعال سازمانی پیدا نشد. هیچ داده آزمایشی ساخته نشده است.</p> : (
            <div className="grid gap-4 lg:grid-cols-2">{tenantSnapshots.map((snapshot) => <article key={snapshot.tenant.id} className="rounded-2xl border border-white/10 bg-white/[.04] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-extrabold">{snapshot.tenant.name}</h3><p className="mt-1 text-xs text-slate-400" dir="ltr">{snapshot.tenant.slug}</p></div><span className="rounded-full border border-[#00ff9d]/30 px-3 py-1 text-xs text-[#00ff9d]">{statusLabel(snapshot.tenant.status)}</span></div>
              <p className="mt-3 text-xs text-slate-400">نقش حساب: {snapshot.role || "نامشخص"}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">{snapshot.counts.map((item) => <div key={item.label} className="rounded-xl bg-black/20 p-3"><p className="text-xs text-slate-400">{item.label}</p><p className="mt-1 text-xl font-bold">{item.error || item.count === null ? "—" : item.count}</p></div>)}</div>
              <div className="mt-4 rounded-xl border border-white/10 p-3">
                <p className="text-sm font-bold">ماژول‌های تخصصی رشته</p>
                <p className="mt-1 text-xs text-slate-400">{snapshot.specialistError ? "خواندن ماژول‌های تخصصی ناموفق بود." : `${snapshot.specialistCount} فعال از ${snapshot.specialistConfigured} رکورد موجود`}</p>
                <p className="mt-1 text-[11px] text-slate-500">رکوردهای این بخش مستقل هستند و در این اصلاح تغییر نمی‌کنند.</p>
              </div>
              {snapshot.capabilityError
                ? <p className="mt-4 text-xs text-amber-200">جدول قابلیت‌های مرکزی هنوز در پایگاه داده در دسترس نیست؛ اجرای migration لازم است.</p>
                : <CoreModuleControls tenantId={snapshot.tenant.id} modules={coreModules} enabledKeys={snapshot.capabilityKeys} canManage={["owner", "admin"].includes(snapshot.role)} />}
              <p className="mt-3 text-[11px] text-amber-200/80">فعال بودن یک قابلیت به‌تنهایی اثبات عملیاتی بودن گردش‌کار آن نیست.</p>
            </article>)}</div>
          )}
        </section>

        <section className="mt-10">
          <div className="mb-5"><p className="text-xs font-bold tracking-[.2em] text-[#00ff9d]">CORE CAPABILITIES</p><h2 className="mt-2 text-xl font-extrabold">۱۵ قابلیت مرکزی</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{coreModules.map((module) => <article key={module.id} className="rounded-xl border border-white/10 bg-white/[.035] p-4"><h3 className="font-bold">{module.title}</h3><p className="mt-1 text-[10px] font-semibold tracking-wide text-[#00ff9d]/80" dir="ltr">{module.englishTitle}</p><p className="mt-2 text-xs leading-6 text-slate-400">{module.description}</p><p className="mt-2 text-[11px] text-amber-200">وضعیت عملیاتی: تأییدنشده تا آزمون سرتاسری</p></article>)}</div>
        </section>
        <footer className="mt-10 border-t border-white/10 py-5 text-xs text-slate-500">METATYA SPORTS OS · داده‌ها بر اساس عضویت حساب جاری خوانده می‌شوند.</footer>
      </div>
    </main>
  );
}
