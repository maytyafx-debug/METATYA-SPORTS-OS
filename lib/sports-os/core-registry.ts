/**
 * METATYA SPORTS OS — canonical central module registry.
 *
 * This file defines the product architecture and navigation metadata only.
 * It deliberately does not claim that a module is operational. Operational
 * status must be established by an end-to-end test of its real workflow.
 */

export type ModuleLayer =
  | "governance"
  | "platform"
  | "domain"
  | "experience"
  | "commercial";

export type VerificationState =
  | "not_verified"
  | "foundation_only"
  | "verified_operational";

export type CoreModule = {
  id: string;
  title: string;
  englishTitle: string;
  description: string;
  layer: ModuleLayer;
  shared: boolean;
  route?: string;
  verification: VerificationState;
};

export const coreModules: CoreModule[] = [
  { id: "identity-access", title: "هویت و دسترسی", englishTitle: "Identity & Access", description: "حساب‌ها، ورود، نقش‌ها، مجوزها و محدوده دسترسی کاربران", layer: "governance", shared: true, verification: "not_verified" },
  { id: "organization", title: "سازمان و ساختار", englishTitle: "Organization Management", description: "فدراسیون‌ها، هیئت‌ها، واحدها، باشگاه‌ها و مراکز ورزشی", layer: "governance", shared: true, verification: "not_verified" },
  { id: "tenant-boundaries", title: "مرزبندی رشته و سازمان", englishTitle: "Tenant & Domain Isolation", description: "جداسازی داده، عملیات و دسترسی هر سازمان و رشته", layer: "governance", shared: true, verification: "not_verified" },
  { id: "security-audit", title: "امنیت و ممیزی", englishTitle: "Security & Audit", description: "سیاست‌های امنیتی، ثبت رویدادها و ردپای تغییرات", layer: "platform", shared: true, verification: "not_verified" },
  { id: "workflow", title: "گردش‌کار و تأیید", englishTitle: "Workflow Engine", description: "درخواست، بررسی، ارجاع، تأیید، رد و انتشار", layer: "platform", shared: true, verification: "not_verified" },
  { id: "data-core", title: "هسته داده", englishTitle: "Data Core", description: "مدل داده، اعتبارسنجی، روابط و قواعد نگهداری اطلاعات", layer: "platform", shared: true, verification: "not_verified" },
  { id: "files-documents", title: "اسناد و پرونده‌ها", englishTitle: "Files & Documents", description: "بارگذاری، نگهداری، بازیابی و کنترل دسترسی اسناد", layer: "platform", shared: true, verification: "not_verified" },
  { id: "notifications", title: "اعلان و پیام‌رسانی", englishTitle: "Notifications", description: "اعلان‌های درون‌سامانه‌ای و کانال‌های ارتباطی مجاز", layer: "platform", shared: true, verification: "not_verified" },
  { id: "api-integrations", title: "درگاه API و یکپارچگی", englishTitle: "API Gateway & Integrations", description: "رابط‌های امن برای اتصال سرویس‌ها و سامانه‌های مجاز", layer: "platform", shared: true, verification: "not_verified" },
  { id: "analytics", title: "گزارش و تحلیل", englishTitle: "Analytics & Reporting", description: "شاخص‌ها، گزارش‌های مدیریتی و پایش عملکرد", layer: "platform", shared: true, verification: "not_verified" },
  { id: "public-portal", title: "مدیریت پورتال عمومی", englishTitle: "Public Portal Management", description: "محتوا، اخبار، اطلاعیه‌ها و انتشار اطلاعات تأییدشده", layer: "experience", shared: true, route: "/portal", verification: "not_verified" },
  { id: "user-services", title: "خدمات کاربران", englishTitle: "User Services", description: "پروفایل، درخواست‌ها، پیگیری و خدمات غیرمدیریتی کاربران", layer: "experience", shared: true, verification: "not_verified" },
  { id: "subscription", title: "اشتراک و خدمات", englishTitle: "Subscription & Services", description: "طرح‌های اشتراک، سطح خدمات و تخصیص قابلیت‌ها", layer: "commercial", shared: true, verification: "not_verified" },
  { id: "configuration", title: "تنظیمات مرکزی", englishTitle: "Core Configuration", description: "تنظیمات سامانه، سیاست‌های عمومی و پیکربندی سازمانی", layer: "platform", shared: true, verification: "not_verified" },
  { id: "sports-directory", title: "مدیریت رشته‌های ورزشی", englishTitle: "Sports Directory", description: "تعریف رشته‌ها، قواعد پایه و اتصال ماژول‌های تخصصی", layer: "domain", shared: true, verification: "not_verified" },
];

export const sportDomains = [
  { id: "shooting", title: "تیراندازی", englishTitle: "SHOOTING", route: "/portal", sequence: 1 },
  { id: "football", title: "فوتبال", englishTitle: "FOOTBALL", route: "/football", sequence: 2 },
  { id: "volleyball", title: "والیبال", englishTitle: "VOLLEYBALL", route: "/volleyball", sequence: 3 },
] as const;

export const sportModuleAreas = [
  "athletes",
  "coaches",
  "referees",
  "clubs-and-centres",
  "teams-and-rosters",
  "competitions-and-registration",
  "results-and-rankings",
  "training-and-talent",
  "facilities-and-reservations",
  "fees-and-payments",
  "honors-and-certificates",
  "hall-of-fame",
  "correspondence",
  "finance-and-assets",
  "announcements-and-news",
  "reports-and-analytics",
  "public-portal",
  "users-and-permissions",
] as const;

export const coreVerificationLabels: Record<VerificationState, string> = {
  not_verified: "عملیاتی: تأییدنشده",
  foundation_only: "زیرساخت اولیه؛ آزمون عملیاتی لازم است",
  verified_operational: "عملیاتی: آزمون سرتاسری موفق",
};
