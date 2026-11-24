# نقشه اجرایی یکپارچه تا بهره‌برداری نهایی — هیئت ورزشی استان ایلام

تاریخ ثبت: 2026-11-24  
مخزن مرجع: `maytyafx-debug/METATYA-SPORTS-OS`  
شاخه نگهدارنده این سند: `integration/ilam-operational-readiness-v1`

## اصل اجرایی
این سند فهرست واحد گیت‌های باقی‌مانده است. قابلیت‌هایی که در PRها یا مستندات موجودند دوباره ساخته نمی‌شوند. وضعیت هر مورد باید با شواهد قابل بازتولید ثبت شود: `implemented`، `tested-isolated`، `verified-live`، `staging-accepted` یا `production-operational`. موفقیت CI یا migration replay ایزوله به‌تنهایی اثبات بهره‌برداری زنده نیست.

## هویت سازمانی
- سازمان مادر: «هیئت ورزشی استان ایلام»
- Tenant ID: `18dbd7e2-bdb1-4a82-b742-b1c6b2e0128c`
- Slug: `ilam-sports-board`
- Status: `active`
- شناسه پروژه Supabase: `megbqtoihsuouiaxpifl`
- نکته معماری: جدول فعلی `public.sports_tenants` رابطه والد/فرزند ندارد. سلسله‌مراتب استان ← هیئت رشته‌ای ← شهرستان ← باشگاه باید در migration افزایشی و سازگار با داده فعلی طراحی شود؛ تا زمان تصویب و اجرای جداگانه، رابطه والد/فرزند عملیاتی فرض نشود.

## مسیر واحد اجرا

### گیت 1 — تثبیت زنجیره Git و PR
- PRهای موجود بررسی و بر اساس وابستگی واقعی مرتب شوند؛ کدهای تکراری دوباره تولید نشوند.
- PR #21 ادغام شده است؛ commit: `f60e5c837d3e74f95d94ec567e4a486249bcc7a1`.
- PR #17: Migration replay موفق است؛ روی head فعلی هنوز اجرای quality CI تأیید نشده است.
- PR #18 و PR #20 و PR #23 باید روی زنجیره پایه سازگار و بدون اختلاف مخرب بررسی شوند.
- PR #23 در حال حاضر بسته درگاه عمومی و تالار افتخارات است و tenant استان در توضیحات آن به‌روز شده است.
- PRهای Draft تا تکمیل review، تست و مجوز مالک، ادغام‌شده تلقی نشوند.

### گیت 2 — تطبیق تاریخچه و schema دیتابیس
- وضعیت ثبت‌شده قبلی: 21 migration در ledger زنده؛ 36 migration در مخزن؛ 16 مورد تطبیق‌شده؛ 20 مورد فاقد ledger entry؛ 5 نسخه تاریخی در دیتابیس فاقد منبع متناظر در مخزن.
- پنج migration تاریخی مفقود نباید حدس زده یا با فایل جعلی جایگزین شوند؛ منبع معتبر باید از backup/artifact/history بازیابی شود.
- 20 migration pending باید تک‌به‌تک با schema، grants، policies و داده زنده مقایسه شوند؛ برای اختلاف‌ها فقط migration افزایشی و مستند پیشنهاد شود.
- مهاجرت‌های فید عمومی و `sports_hall_of_fame` هنوز در دیتابیس زنده تأیید نشده‌اند.
- هیچ migration زنده، seed، DDL/DML، grant، policy، Auth یا Storage بدون تأیید مستقل اجرا نشود.

### گیت 3 — امنیت، حریم خصوصی و حاکمیت
- بررسی least privilege برای نقش‌ها، RLS/FORCE RLS، grants، توابع privileged و مسیرهای server-only.
- رفع موارد ثبت‌شده از جمله مجوزهای گسترده، TRUNCATE و DELETE grants فقط پس از اثبات قرارداد دسترسی و تست منفی.
- سه جدول RLS-enabled بدون policy و وضعیت leaked-password protection باید با تصمیم امنیتی مستند تعیین تکلیف شوند.
- اطلاعات خصوصی ورزشکاران، به‌ویژه افراد زیر 18 سال، در API عمومی، بازار استعداد و مسیرهای استعدادیابی افشا نشود.
- رضایت سرپرست و محدودیت‌های سنی باید پیش از هر قابلیت عمومی/بازاریابی مرتبط، واقعاً enforce و آزمون شوند.

### گیت 4 — تکمیل دو درگاه متصل
- درگاه عمومی: اخبار و اطلاعیه‌های تأییدشده، مراکز، نتایج و تقویم، تالار افتخارات.
- پنل مدیریت: کنترل سازمانی و tenant، اعضا، رشته‌ها، باشگاه‌ها، مربیان، داوران، مسابقات، مالی و گزارش‌ها.
- پنل ورزشکار: ورود، پرونده و نتایج متعلق به خودش، عضویت و تمدید؛ بیمه، شهریه، مدال‌ها و درخواست اصلاح اطلاعات فقط وقتی نمایش داده شوند که API و قرارداد داده معتبر و آزموده دارند.
- هر دو درگاه از هسته مشترک احراز هویت، tenant، API و داده استفاده کنند؛ اما تجربه و سطح دسترسی آن‌ها مستقل بماند.

### گیت 5 — تکمیل ماژول‌ها بدون دوباره‌کاری
- رشته‌های ورزشی به‌عنوان ماژول‌های یک محصول مشترک، نه سامانه‌های جدا.
- سازمان‌ها، شهرستان‌ها، باشگاه‌ها، اماکن، اعضا، مربیان و داوران.
- مسابقات، نتایج، جدول‌ها، تقویم و سوابق.
- افتخارات و گواهی دیجیتال با workflow تأیید و انتشار.
- استعدادیابی مبتنی بر داده معتبر و رضایت؛ بدون تولید امتیاز یا استنباط فاقد پشتوانه.
- خدمات مالی، بیمه، پرداخت و اعلان‌ها فقط با provider/اتصال واقعی و گزارش reconciliation عملیاتی اعلام شوند.

### گیت 6 — آزمون پذیرش انتها به انتها
- CI: typecheck، lint، unit tests، dependency audit و production build روی آخرین head هر PR.
- دیتابیس ایزوله: replay کامل migrationها و آزمون RLS، tenant isolation، privacy و مسیرهای privileged.
- E2E با داده ساختگی: ورود نقش‌های مجاز، گردش کار مدیر، انتشار محتوای عمومی، ورود ورزشکار، مشاهده فقط پرونده خودش، ثبت درخواست و پیگیری نتیجه.
- سناریوهای منفی: tenant دیگر، نقش غیرمجاز، داده خصوصی، فایل غیرمجاز، دسترسی مستقیم به endpoint و وضعیت رضایت نامعتبر.
- آزمون restore از backup و ثبت شواهد recovery پیش از انتشار نهایی.
- هیچ داده واقعی ورزشکار یا فرد زیر سن قانونی در fixtureهای تست استفاده نشود.

### گیت 7 — Staging و انتشار
- محیط Staging هدف: `mtx-sportsos-staging` با URL `https://mtx-sportsos-staging.netlify.app/`.
- نسخه فعلی Staging قبلاً از زنجیره قدیمی PR #16 گزارش شده؛ تا deploy و read-back نسخه candidate، staging یکپارچه محسوب نشود.
- متغیرهای محیطی لازم برای tenant عمومی و feed باید فقط پس از تأیید مقدار/دامنه و secret handling تنظیم شوند.
- آزمون مرورگر واقعی و acceptance sign-off روی Staging انجام شود.
- Production deploy تنها پس از عبور تمام گیت‌ها و تأیید مستقل انتشار انجام شود.
- پس از انتشار: health checks، logs، error rate، smoke tests، backup/recovery evidence و rollback plan ثبت شوند.

## موانع شناخته‌شده و تصمیمات ممنوع
1. پنج migration تاریخی مفقود: بازیابی منبع؛ جعل یا بازسازی حدسی ممنوع.
2. 20 migration بدون ledger entry: تطبیق و reconciliation؛ اجرای یکجای کور ممنوع.
3. نبود hierarchy در `sports_tenants`: طراحی افزایشی؛ فرض وجود parent/child ممنوع.
4. نبود schema زنده فید عمومی و تالار افتخارات طبق بررسی قبلی: تا اجرای تأییدشده، feature live محسوب نشود.
5. Data API، env vars، Storage و آزمون مرورگر: صرفاً پس از read-back و شواهد runtime تأیید شوند.
6. Merge، اجرای migration زنده و deploy: هرکدام نیازمند تأیید مشخص و مستقل هستند.

## تعریف پایان
پروژه فقط وقتی `production-operational` است که دو درگاه روی نسخه منتشرشده کار کنند، تمام ماژول‌های وعده‌داده‌شده به داده/سرویس واقعی متصل باشند، تست‌های امنیت و E2E موفق باشند، backup/restore و monitoring تأیید شوند و هیچ blocker بحرانی باز نمانده باشد.

## ثبت تغییرات این سند
- این فایل فقط سند اجرایی است؛ هیچ schema، داده، secret، policy، Auth، Storage یا deployment را تغییر نمی‌دهد.
- این سند مجوز اجرای عملیات حساس نیست.


## Fresh runtime and security evidence — 2026-11-24

- Supabase project status is `ACTIVE_HEALTHY`; read-only migration ledger returned 21 applied versions.
- The active provincial tenant remains `ilam-sports-board` with the previously recorded UUID. The live tenant table has five rows and still has no `parent_tenant_id` or `organization_type` columns; the candidate hierarchy migration is not live.
- Security advisor: three RLS-enabled tables (`data_bank`, `finance_ledger`, `monetization_opportunities`) have no policies. A separate read-only grant check found no `anon` or `authenticated` table grants on those tables; only `service_role` has table grants. Keep these tables server-only; do not add permissive policies just to silence the INFO notice.
- Auth leaked-password protection is disabled. This is a project Auth setting and remains a dashboard/operator gate.
- Performance advisor: eight uncovered foreign keys. Seven have candidate covering indexes with isolated replay assertions; the eighth is on `sports_specialist_profile_history`, whose historical source is missing, so its index is deferred.
- Netlify staging site `mtx-sportsos-staging` currently publishes commit `5a0cce0740e579c3bf582b954449f208123bc968` from `feat/ilam-sports-dashboard-foundation-v1`, not the integrated PR #23 candidate. The environment-variable read operation returned a site/team lookup error, so required runtime configuration remains unverified.
- The candidate PR #23 (head `35322e43ef6d108edbe0e6854e5b595d8b769e7f`, still Draft and based on PR #17) includes Hall of Fame consent protections, additive tenant hierarchy, and seven FK indexes. Current-head quality CI and full isolated migration replay both pass: [CI 45476449004](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45476449004), [migration replay 45476449027](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/actions/runs/45476449027).

No live schema, Auth setting, Netlify environment variable, deploy, or PR merge was changed.
