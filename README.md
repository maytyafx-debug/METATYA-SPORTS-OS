# METATYA SPORT OS

هسته ماژولار و چندسازمانی مدیریت باشگاه‌ها و سازمان‌های ورزشی. هسته مشترک مستقل از رشته ورزشی است و قابلیت‌های تخصصی هر رشته در ماژول‌های جداگانه توسعه می‌یابد.

## معماری پایه

- **Core Platform:** احراز هویت، کاربران، نقش‌ها، مجوزها و تنظیمات
- **Multi-Tenancy:** سازمان‌ها، باشگاه‌ها، عضویت‌ها و جداسازی داده هر سازمان
- **Sports Engine:** اعضا، مربیان، گروه‌ها، تمرین‌ها، رویدادها و نتایج
- **Business Engine:** امور مالی، شهریه، پرداخت، قرارداد و بیمه
- **Sport Modules:** قواعد و فرم‌های اختصاصی هر رشته، بدون وابسته‌کردن هسته به یک رشته
- **Portals:** پنل مدیر، مربی، ورزشکار و سرپرست
- **Intelligence:** گزارش‌ها، تحلیل عملکرد و مسیر رشد ورزشکار

## محدوده پیاده‌سازی فعلی

- پایه Next.js و Supabase SSR
- ورود و خروج کاربر
- عضویت چندسازمانی و انتخاب سازمان فعال
- کنترل دسترسی API با بررسی مجدد هویت و عضویت فعال
- جداول پایه سازمان، عضویت، عضو، رویداد و نتیجه
- سیاست‌های RLS پایه در تاریخچه Supabase موجود است؛ هم‌راستاسازی نقش‌ها در Migration زمان‌دار پیشنهادی و هنوز اجرا نشده است
- آزمون واحد ماتریس نقش‌ها در CI
- داشبورد اولیه برای ثبت و مشاهده اعضا، رویدادها و نتایج
- گردش CI برای TypeScript، ESLint و build

قابلیت‌های مالی، بیمه، تمرین، پرتال‌های اختصاصی، گزارش‌های پیشرفته و ماژول‌های رشته‌ای در نقشه راه هستند و هنوز نباید به‌عنوان قابلیت تکمیل‌شده تلقی شوند.

## راه‌اندازی محلی

1. فایل `.env.example` را به `.env.local` کپی کنید.
2. `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` را تنظیم کنید. اپلیکیشن فعلی از کلید عمومی Publishable استفاده می‌کند؛ متغیر قدیمی `NEXT_PUBLIC_SUPABASE_ANON_KEY` دیگر توسط کد runtime خوانده نمی‌شود.
3. وابستگی‌ها را نصب کنید: `npm install`
4. کنترل‌ها را اجرا کنید: `npm run typecheck`، `npm run lint` و `npm run build`
5. برای اجرای توسعه: `npm run dev`

هرگز کلید `service_role` یا کلید secret را در متغیرهای `NEXT_PUBLIC_*` قرار ندهید و فایل `.env.local` را commit نکنید.

## وضعیت دیتابیس و اجرای Migration

تاریخچهٔ Migrationهای تاریخی در PR #10 بازیابی و در شاخهٔ اصلی ادغام شده است. زنجیرهٔ تاریخی و آزمون‌های امنیت، جداسازی Tenant، تاریخچهٔ اعضا و ماژول والیبال در PostgreSQL ایزولهٔ CI با موفقیت اجرا شده‌اند.

**وضعیت دیتابیس زنده:** هیچ‌یک از Migrationهای جدید امنیتی/والیبال در این مرحله روی Supabase زنده اجرا نشده‌اند. ممیزی قبلی یک اختلاف مهم میان تاریخچهٔ ثبت‌شده و ساختار زندهٔ جدول تاریخچهٔ اعضا را نشان داده است؛ بنابراین موفقیت CI مجوز اجرای زنده نیست. پیش از هر Migration زنده باید ساختار و ledger دوباره به‌صورت read-only تطبیق داده شوند، برنامهٔ پشتیبان‌گیری/بازیابی تأیید شود و مجوز جداگانهٔ مالک دریافت شود.

Migration اختصاصی والیبال با نام `20261119180000_010_volleyball_operational_module.sql` فقط در آزمون ایزوله اجرا می‌شود. اجرای آن روی Supabase زنده، Seed یا هر تغییر schema/data زنده در این مرحله انجام نمی‌شود.

## امنیت Tenant

مرورگر شناسه سازمان انتخاب‌شده را در هدر `x-tenant-id` می‌فرستد. سرور این مقدار را به‌تنهایی معتبر نمی‌داند: در هر درخواست، کاربر را با `auth.getUser()` احراز می‌کند و عضویت فعال همان کاربر در همان سازمان را از دیتابیس بررسی می‌کند. سپس کوئری‌ها به شناسه سازمان تأییدشده محدود می‌شوند. RLS نیز لایه دفاعی مستقل است.

## استانداردهای توسعه

- جداسازی سخت‌گیرانه داده بین Tenantها
- اصل حداقل دسترسی و بررسی مجوز در سرور
- اعتبارسنجی ورودی و ثبت تاریخچه تغییرات
- حفظ مالکیت داده و مجوزهای صریح
- پشتیبان‌گیری و بازیابی امن
- تست، ممیزی امنیتی و استقرار قابل‌تکرار
- توسعه ماژول‌های رشته‌ای بدون شکستن هسته مشترک

## استاندارد مادر اکوسیستم METATYA

این پروژه ملزم به رعایت [استاندارد مادر مهندسی و حاکمیت اکوسیستم METATYA](https://github.com/maytyafx-debug/metatya-ai-core/blob/main/METATYA_ECOSYSTEM_STANDARD.md) است. این سند قواعد مشترک مالکیت و مجوز، امنیت، حریم خصوصی، صحت داده، کیفیت مهندسی، تست، بازیابی و حاکمیت را برای همه محصولات و پروژه‌های METATYA تعریف می‌کند. قواعد تخصصی این مخزن باید مکمل آن باشند و نباید الزام‌های مادر را تضعیف کنند.


## استقرار آزمایشی روی Netlify

مخزن متصل به پروژه Netlify:

`https://github.com/maytyafx-debug/METATYA-SPORTS-OS`

شاخه انتشار: `main`  
Base directory: ریشه مخزن (خالی یا `/`)  
Build command: `npm run build`  
Publish directory: `.next`  
Node.js: نسخه 22

فایل `netlify.toml` در ریشه مخزن همین تنظیمات را ثبت می‌کند. Netlify نسخه سازگار Next.js Runtime را خودکار تشخیص می‌دهد و نیازی به نصب دستی `@netlify/plugin-nextjs` نیست. برای App Router، SSR و API Routes هیچ rewrite عمومی `/* → /index.html` اضافه نکنید.

### Environment Variables در Netlify

در **Project configuration → Environment variables** دو متغیر زیر را ثبت کنید:

| نام | مقدار |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | آدرس پروژه Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | کلید عمومی Publishable همان پروژه |

هر دو متغیر باید برای **Production** و **Deploy Previews** موجود باشند و Scope آن‌ها دست‌کم شامل **Builds** و **Functions** باشد (All scopes نیز مناسب است). چون پیشوند `NEXT_PUBLIC_` دارند، مقدارشان در bundle مرورگر قرار می‌گیرد؛ گزینه **Contains secret values** را برایشان فعال نکنید. هرگز `service_role`، Secret API Key، رمز دیتابیس یا JWT secret را در متغیرهای عمومی وارد نکنید.

**پاک‌سازی متغیر قدیمی:** در Netlify متغیر `NEXT_PUBLIC_SUPABASE_ANON_KEY` فعلی به‌عنوان Secret علامت خورده است. کد جدید دیگر آن را نمی‌خواند. پس از افزودن و تأیید `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`، متغیر قدیمی را از Netlify حذف کنید تا یک کلید عمومیِ bundleشونده به‌اشتباه در مخزن Secrets نگهداری نشود.

### مراحل بعد از Deploy

1. Build Logs را بررسی کنید و موفقیت مراحل Next.js build و Netlify Runtime را تأیید کنید.
2. دامنه نهایی Netlify را در Supabase → Authentication → URL Configuration به‌عنوان Site URL ثبت کنید.
3. مسیر `https://YOUR-NETLIFY-DOMAIN/auth/callback` را به Redirect URLs مجاز اضافه کنید.
4. ورود با حساب مجاز، Refresh، انتخاب سازمان فعال و APIهای عملیاتی را با داده آزمایشی بررسی کنید.
5. دسترسی سایت را در حالت Team SSO/private نگه دارید. انتشار عمومی و استفاده از داده واقعی ورزشکاران تا تکمیل آزمون‌های امنیتی مجاز نیست.

این استقرار فقط کد برنامه را Build می‌کند؛ هیچ migration یا SQL روی Supabase اجرا نمی‌شود. Migrationها و Seedها خارج از چرخه Deploy هستند و در این مرحله نباید اجرا شوند.


## عملیات یکپارچه هیئت والیبال

نقشه و دامنه اجرایی ماژول یکپارچه هیئت والیبال در [VOLLEYBALL_FEDERATION_OPERATIONS.md](docs/VOLLEYBALL_FEDERATION_OPERATIONS.md) ثبت شده است. نسخه توسعه شامل پایه داده و API چندبخشی برای ساختار سازمانی، عضویت، مربیان و داوران، آموزش، ارزیابی و مسیر رشد، اماکن، مالی، بیمه و اطلاع‌رسانی و یک میزکار فارسی در مسیر `/volleyball/operations` است. این قابلیت‌ها تا موفقیت CI، بازپخش ایزوله Migration و آزمون Deploy Preview تأییدشده محسوب نمی‌شوند؛ Migration زنده اجرا نشده است.

## ماژول والیبال

نسخهٔ توسعه شامل مدیریت تیم‌ها و اعضای تیم، مسابقات، فهرست بازیکنان، مسئولان مسابقه، ثبت امتیاز، ارسال و تأیید نتیجه و محاسبهٔ جدول بر مبنای نتایج تأییدشده است. مسیر رابط کاربری `/volleyball` و APIهای تخصصی آن از هستهٔ احراز هویت، Tenant و مجوزهای مشترک استفاده می‌کنند.

این کد تا عبور نسخهٔ یکپارچه از CI، بررسی امنیتی نهایی و تعیین تکلیف Migrationهای دیتابیس، «آمادهٔ بهره‌برداری زنده» محسوب نمی‌شود. هیچ دادهٔ واقعی ورزشکاران یا افراد زیر سن قانونی نباید در تست‌ها استفاده شود.

## پلتفرم مشترک تمام رشته‌های ورزشی

قابلیت‌های فنی و مدیریتی مشترک فقط یک‌بار در Sports OS ساخته می‌شوند و تمام ماژول‌های ورزشی از آن استفاده می‌کنند: مدیریت ادمین، تنظیمات، نقش‌ها و مجوزها، گزارش‌گیری، audit، پشتیبان‌گیری و بازیابی، پایش، اعلان‌ها، فایل‌ها و یکپارچه‌سازی‌ها.

سند مرجع: [پلتفرم مشترک تمام رشته‌های ورزشی](docs/SPORTS_OS_SHARED_PLATFORM.md). این سند نیازمندی معماری است و به‌تنهایی اثبات پیاده‌سازی نیست.

## ممیزی و وضعیت امنیتی

- [گزارش ممیزی پایه فاز صفر](docs/SPORTS_OS_PHASE_0_BASELINE_AUDIT.md)
- [ممیزی منبع و تاریخچه Migrationهای Supabase](docs/SUPABASE_MIGRATION_SOURCE_AUDIT.md)
- [قرارداد امنیت چندسازمانی و داده خصوصی ورزشکار](docs/TENANT_SECURITY_MODEL.md)

تاریخچه Migrationهای پایگاه داده هنوز در مخزن کامل و قابل بازسازی نیست. Migration امنیتی جدید فقط پیشنهاد شده و تا بازیابی منابع تاریخی و آزمون در محیط ایزوله نباید روی پایگاه داده زنده اجرا شود.


## Release validation checkpoint — 2026-11-24

This branch is under integration review and is not a production release. It is currently 51 commits ahead and 12 commits behind `main`; GitHub reports the pull request as non-mergeable. The federation operations SQL is covered only by the branch's isolated replay assertions and must not be applied to live Supabase until its source chain, schema drift, and permissions are reconciled and separately approved.

The PR must pass the repository quality CI and migration/security replay against the current base before integration. A successful Netlify Deploy Preview alone does not prove database compatibility or operational readiness. No live database changes or production deployment are authorized by this checkpoint.
