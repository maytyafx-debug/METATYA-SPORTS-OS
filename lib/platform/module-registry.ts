export type SportsModuleLifecycle =
  | "planned"
  | "available"
  | "preview"
  | "active"
  | "suspended"
  | "retired";

export type SportsModuleManifest = {
  key: string;
  title: string;
  description: string;
  statusLabel: string;
  lifecycle: SportsModuleLifecycle;
  featureFlag: string;
  coreContractVersion: 1;
  enabledByDefault: false;
  scope: "organization";
  surfaces: readonly ("internal" | "public" | "athlete")[];
  requiredCapabilities: readonly string[];
  roadmap: readonly string[];
};

/**
 * Declarative catalogue of module roadmaps.
 *
 * This registry is not an authorization source or a runtime feature-flag
 * service. Every module remains disabled by default until a separately
 * reviewed server-side rollout and authorization implementation exists.
 */
export const SPORTS_MODULES = [
  {
    key: "organization",
    title: "ساختار سازمانی",
    description: "مدیریت ساختار استانی، واحدها، محدوده فعالیت و ارتباطات سازمانی.",
    statusLabel: "نیازمند تکمیل",
    lifecycle: "planned",
    featureFlag: "sports.module.organization",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["organization.read", "organization.manage"],
    roadmap: ["تعیین مدل و سطوح سازمانی", "تعریف عضویت و دسترسی هر سطح", "پیاده‌سازی گردش‌کار و آزمون جداسازی داده‌ها"],
  },
  {
    key: "coaches",
    title: "بانک اطلاعات مربیان",
    description: "پرونده تخصصی مربیان، مدارک، سوابق فعالیت و وضعیت اعتبار.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.coaches",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["coaches.read", "coaches.manage"],
    roadmap: ["تعریف پرونده و مدارک مربی", "اعتبارسنجی صلاحیت و سوابق", "اتصال کنترل‌شده به تیم‌ها و برنامه‌ها"],
  },
  {
    key: "referees",
    title: "بانک اطلاعات داوران",
    description: "پرونده عوامل داوری، درجات حرفه‌ای، مدارک و سوابق ارزیابی.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.referees",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["referees.read", "referees.manage"],
    roadmap: ["تعریف پرونده و درجات", "تخصیص به رویدادها", "ثبت ارزیابی و سوابق"],
  },
  {
    key: "competitions",
    title: "مدیریت مسابقات و ثبت‌نام",
    description: "تقویم رقابت‌ها، دریافت درخواست، بررسی مدارک و نهایی‌سازی ثبت‌نام.",
    statusLabel: "نیازمند API اختصاصی",
    lifecycle: "planned",
    featureFlag: "sports.module.competitions",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal", "public", "athlete"],
    requiredCapabilities: ["competitions.read", "competitions.manage"],
    roadmap: ["تعریف رویداد و شرایط ثبت‌نام", "دریافت و بررسی درخواست‌ها", "تأیید نهایی و اطلاع‌رسانی"],
  },
  {
    key: "fees",
    title: "شهریه و پرداخت‌ها",
    description: "تعریف تعرفه، صدور صورتحساب، پیگیری وضعیت و رسید پرداخت.",
    statusLabel: "نیازمند اتصال مالی",
    lifecycle: "planned",
    featureFlag: "sports.module.fees",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal", "athlete"],
    requiredCapabilities: ["fees.read", "fees.manage"],
    roadmap: ["تعریف تعرفه و صورتحساب", "اتصال امن به درگاه معتبر", "رسید و تطبیق مالی"],
  },
  {
    key: "documents",
    title: "اسناد و مکاتبات",
    description: "ثبت و پیگیری نامه‌ها، اسناد، ارجاع‌ها و گردش مکاتبات.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.documents",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["documents.read", "documents.manage"],
    roadmap: ["ثبت و شماره‌گذاری", "ارجاع و گردش کار", "بایگانی و جست‌وجو"],
  },
  {
    key: "finance",
    title: "امور مالی",
    description: "بودجه، دریافت‌ها، هزینه‌ها و گزارش‌های مالی با دسترسی تفکیک‌شده.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.finance",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["finance.read", "finance.manage"],
    roadmap: ["تعریف سرفصل‌ها و نقش‌های مالی", "ثبت و تأیید اسناد", "گزارش‌گیری و تطبیق"],
  },
  {
    key: "assets",
    title: "اموال و امکانات",
    description: "فهرست اموال، اماکن، تجهیزات، تحویل و سوابق نگهداری.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.assets",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal", "public"],
    requiredCapabilities: ["assets.read", "assets.manage"],
    roadmap: ["ثبت دارایی و مکان", "تحویل و نگهداری", "ممیزی و گزارش"],
  },
  {
    key: "communications",
    title: "ارتباطات و اطلاع‌رسانی",
    description: "اطلاعیه‌ها، پیام‌ها، اعلان‌ها و یادآوری‌های زمان‌بندی‌شده.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.communications",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal", "public", "athlete"],
    requiredCapabilities: ["communications.read", "communications.manage"],
    roadmap: ["مدیریت اطلاعیه", "تنظیم مخاطب و رضایت", "پیگیری تحویل پیام"],
  },
  {
    key: "security",
    title: "کاربران و امنیت",
    description: "مدیریت کاربران، نقش‌ها، مجوزها و سوابق رویدادهای حساس.",
    statusLabel: "نیازمند تکمیل کنترل دسترسی",
    lifecycle: "planned",
    featureFlag: "sports.module.security",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["security.read", "security.manage"],
    roadmap: ["تکمیل ماتریس نقش و قابلیت", "تطبیق API و سیاست‌های RLS", "آزمون دسترسی و ثبت رخدادهای ممیزی"],
  },
  {
    key: "settings",
    title: "تنظیمات سامانه",
    description: "تنظیمات سازمان، تقویم، دسته‌بندی‌ها و پیکربندی ماژول‌ها.",
    statusLabel: "در نقشه اجرا",
    lifecycle: "planned",
    featureFlag: "sports.module.settings",
    coreContractVersion: 1,
    enabledByDefault: false,
    scope: "organization",
    surfaces: ["internal"],
    requiredCapabilities: ["settings.read", "settings.manage"],
    roadmap: ["پیکربندی سازمان", "نسخه‌بندی تنظیمات", "تاریخچه و بازگشت کنترل‌شده"],
  },
] as const satisfies readonly SportsModuleManifest[];

export type SportsModuleKey = (typeof SPORTS_MODULES)[number]["key"];

export function getSportsModule(key: string): (typeof SPORTS_MODULES)[number] | undefined {
  return SPORTS_MODULES.find((module) => module.key === key);
}
