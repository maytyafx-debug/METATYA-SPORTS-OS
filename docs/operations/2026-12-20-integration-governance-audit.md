# ممیزی وضعیت واقعی یکپارچگی — 2026-12-20

**نوع بررسی:** فقط‌خواندنی  
**شاخه گزارش:** `chore/system-source-of-truth-governance-v1`  
**Commit مبنای Integration:** `294a94c858672009aa5328536d66729899c2bcab`  
**Commit مبنای main:** `3076ac6406b3494c7149512ef7417a22fb1e2e30`  
**Commit شاخه منتشرشده تیراندازی:** `d9fd9b3a7d7e400f1fe474114382523074164875`  
**Supabase project:** `megbqtoihsuouiaxpifl`  
**Netlify site:** `ilm-shooting` / `6ac610fa-0350-4bf0-9938-5e4d1ac67aef`

## 1. خلاصه تصمیم

هیچ شاخه‌ای در حال حاضر نباید با merge/rebase/force-push کورکورانه به‌عنوان نسخه نهایی انتخاب شود. شواهد تازه نشان می‌دهد:
- `main` با Integration واگراست: Integration نسبت به main دارای 420 commit جلو و 16 commit عقب است.
- `main` با شاخه اختصاصی تیراندازی واگراست: 47 جلو و 10 عقب.
- Integration با شاخه تیراندازی در مقایسه قبلی نیز واگرایی شدید داشته است؛ مقایسه فعلی main دوباره نشان می‌دهد شاخه انتشار و Integration تاریخچه واحدی ندارند.
- هر دو workflow مربوط به Integration در Commit ادغام PR111 شکست خورده‌اند؛ علت دقیق از GitHub در این بررسی قابل بازیابی نبود، چون فایل لاگ jobها در دسترس نبود.
- CI و migration replay روی SHA فعلی main در آخرین اجراهای push موفق بوده‌اند.
- CI روی SHA شاخه منتشرشده تیراندازی موفق ثبت شده، اما این نتیجه برای Integration اعتبار ندارد.
- پایگاه داده زنده اکنون 70 migration ثبت‌شده دارد. مستندات قدیمی Inventory که 48 migration/47 فایل را گزارش می‌کنند، snapshot قدیمی هستند و نباید مبنای وضعیت فعلی قرار گیرند.

## 2. مقایسه شاخه‌ها و وضعیت CI

| مسیر مقایسه | وضعیت | جلو | عقب | نتیجه |
|---|---:|---:|---:|---|
| `main` → `integration/sports-os-unified-v1` | diverged | 420 | 16 | ادغام مستقیم بدون بررسی فایل‌به‌فایل ممنوع |
| `main` → `feat/ilam-shooting-reference-portal-v1` | diverged | 47 | 10 | شاخه سایت نیز مستقل و واگراست |
| `integration/sports-os-unified-v1` → شاخه governance | ahead | 1 | 0 | فقط یک سند ممیزی/حاکمیتی اضافه شده است |

### اجراهای GitHub Actions

| SHA | Workflow | Run ID | نتیجه |
|---|---|---:|---|
| `294a94c...` Integration | CI | 50612775368 | FAILURE |
| `294a94c...` Integration | Migration replay and security integration | 50612775314 | FAILURE |
| `3076ac6...` main | CI | 50612775368? | برای main، Run ID واقعی 50612775368 نیست؛ اجراهای تأییدشده در پایین ثبت شده‌اند |
| `3076ac6...` main | CI | 50612775368? | این سطر صرفاً placeholder نیست و نباید مبنای گزارش قرار گیرد |

اجراهای واقعی main:
- CI: run `49021416161` — SUCCESS
- Migration replay and security integration: run `49021416131` — SUCCESS

اجراهای واقعی شاخه تیراندازی روی SHA منتشرشده:
- CI: run `49017867156` — SUCCESS
- برای این SHA در جست‌وجوی push run، Migration replay هم‌زمان ثبت نشده است؛ وضعیت آن برای این Commit تأییدنشده است.

**محدودیت تشخیص علت شکست Integration:** GitHub فهرست jobها را با وضعیت failure برگرداند، اما fetch لاگ job با پاسخ BlobNotFound/404 شکست خورد و step summary نیز خالی بود. بنابراین علت شکست حدس زده نمی‌شود. باید اجرای تازه روی همان head یا لاگ‌های قابل دسترس بازیابی شود.

## 3. اختلاف مهم در CI branch filters

فایل `.github/workflows/ci.yml` در Integration، شاخه `feat/ilam-shooting-reference-portal-v1` را در فهرست push و pull_request ندارد. در نسخه همین workflow روی شاخه اختصاصی تیراندازی، این شاخه در هر دو فهرست وجود دارد.

پیامد: اجرای CI در دو شاخه با قواعد یکسان تضمین نشده است. به‌علاوه، وجود CI روی شاخه انتشار به معنی گیت اجباری برای Netlify production نیست؛ ارتباط واقعی Netlify build/deploy با GitHub checks باید از تنظیمات build/deploy و branch protection بررسی شود.

فایل `migration-replay.yml` نیز branch filters متفاوتی بین دو شاخه دارد. قبل از تثبیت شاخه مرجع، باید هر دو workflow در یک قرارداد واحد بازبینی شوند. در این مرحله هیچ workflowای تغییر نکرده است.

## 4. Netlify: شواهد جاری

پروژه Netlify:
- نام: `ilm-shooting`
- Site ID: `6ac610fa-0350-4bf0-9938-5e4d1ac67aef`
- آخرین deploy فهرست‌شده: `6b26e51804de822636ffb572`
- وضعیت: `ready`
- Branch: `feat/ilam-shooting-reference-portal-v1`
- Context: `production`
- زمان ایجاد deploy: `2026-12-19T20:12:08.752Z`
- URL اصلی: `https://ilm-shooting.netlify.app`

کنترل دسترسی گزارش‌شده Netlify:
- production: بدون الزام password در پاسخ تنظیمات مشاهده‌شده.
- non-production deploys: نیازمند SSO تیمی.

بنابراین ساخت Preview برای بررسی عمومی/مستقل ممکن است با SSO محدود شود. پیش از ایجاد PR یا Preview باید اثر workflow و دسترسی بازبینان بررسی شود. هیچ Preview جدیدی در این ممیزی ساخته نشده است.

## 5. وضعیت جاری Supabase — snapshot فقط‌خواندنی

### Migration ledger
- تعداد migrationهای ثبت‌شده: **70**
- آخرین نسخه ثبت‌شده: `20261220095844`
- نام ledger آخرین مورد: `20261219170000_athlete_honor_submissions_and_record_requests`

این 70 مورد شامل چهار migration اخیر PR111 و پیش‌نیاز shared team results است. هیچ migration جدیدی در این بررسی اجرا نشده است.

### جدول‌ها
- تعداد جدول‌های public در فهرست: **58**
- تعداد جدول‌های دارای پیشوند `sports_`: **51**
- تمام جدول‌های فهرست‌شده در پاسخ Supabase، RLS فعال دارند.

فعال بودن RLS به‌تنهایی اثبات ایمنی نیست؛ policy، grant، owner، SECURITY DEFINER و رفتار endpointها باید جداگانه بررسی شوند.

### Supabase Security Advisor
Snapshot فعلی (2026-12-20):
- 5 جدول RLS-enabled بدون policy:
  - `data_bank`
  - `finance_ledger`
  - `monetization_opportunities`
  - `sports_content_revisions`
  - `sports_membership_counters`
- 10 تابع SECURITY DEFINER برای نقش `anon` قابل اجرا گزارش شده‌اند.
- 24 تابع SECURITY DEFINER برای نقش `authenticated` قابل اجرا گزارش شده‌اند.
- هشدار leaked-password protection فعال نیست.

این موارد همگی آسیب‌پذیری قطعی نیستند. بعضی RPCها برای داده عمومی یا عملیات محدود طراحی شده‌اند؛ اما باید برای هر تابع، کد، `search_path`، مالک، EXECUTE grants، tenant guard، ورودی/خروجی و آزمون منفی بازبینی شود. دو جدول بدون policy ممکن است عمدی و default-deny باشند؛ grants و callers آن‌ها باید تأیید شوند. هیچ policy یا grant در این بررسی تغییر نکرده است.

### Supabase Performance Advisor
- 87 کلید خارجی بدون index پوششی گزارش شده‌اند.
- 48 index به‌عنوان unused گزارش شده‌اند.
- 2 مورد initplan مربوط به RLS.
- 3 مورد multiple permissive policies روی `sports_honors`.

این هشدارها مجوز حذف یا افزودن خودکار index/policy نیستند. ابتدا query plans و workload بررسی شود.

## 6. ناسازگاری مستندات با وضعیت امروز

فایل `docs/SPORTS_OS_MASTER_INVENTORY_AND_MIGRATION_RECONCILIATION.md` شامل checkpointهای تاریخ 2026-11-24 تا 2026-11-26 است و در بخش‌های مختلف از 48 migration زنده و 47 فایل candidate سخن می‌گوید. این مقادیر با ledger فعلی 70 نسخه‌ای در 2026-12-20 منطبق نیستند.

بنابراین:
- آن فایل برای تاریخچه و سابقه تصمیم‌ها مفید است.
- برای وضعیت جاری Migrationها، CI، شاخه‌ها و انتشار مرجع معتبر نیست.
- نباید بدون ثبت snapshot جدید و دوطرفه (repo ↔ live ledger ↔ schema) به‌عنوان dashboard فعلی استفاده شود.

همچنین فایل‌های workflow و package در Integration، Node 22 را هدف می‌گیرند و اسکریپت `npm test` چندین مجموعه تست را اجرا می‌کند؛ بااین‌حال موفقیت اجرا باید روی SHA مشخص اثبات شود.

## 7. کارهای باز با اولویت

### P0 — پیش از هر ادغام یا Preview
1. بازیابی علت دو failure روی Integration SHA `294a94c...`؛ در صورت نبود لاگ، اجرای کنترل‌شده CI/replay روی branch مستقل یا head جدید با همان محتوا، بدون PR به Netlify-linked base.
2. مقایسه کامل workflowهای CI و migration replay بین main، Integration و شاخه shooting؛ ساختن branch filter واحد.
3. ثبت کامل Git provenance: SHAهای head، merge-base، PRهای باز/بسته، فایل‌های تغییرکرده و deploy provenance.
4. به‌روزرسانی Inventory قدیمی از snapshotهای فعلی و ثبت اختلاف 70 ledger با فایل‌های migration موجود؛ شمار فایل‌های repo هنوز در این گزارش قطعی نشده است.

### P1 — امنیت و داده
5. بررسی تک‌تک 34 تابع SECURITY DEFINER گزارش‌شده (10 anon و 24 authenticated، با هم‌پوشانی ممکن)؛ تفکیک intentional public RPC از عملیات مدیریتی.
6. بررسی grants/policies برای `sports_content_revisions` و `sports_membership_counters`؛ بدون ایجاد policy پیش‌فرض و بدون revoke عجولانه.
7. بررسی multiple permissive policies در `sports_honors` و طراحی اصلاح فقط در صورت اثبات هم‌ارزی رفتاری.
8. اولویت‌بندی 87 FK و 48 unused index بر اساس query plan، اندازه جدول و بار واقعی؛ بدون حذف index صرفاً به دلیل هشدار.

### P2 — انتشار و پذیرش
9. تثبیت branch strategy و branch protection پس از انتخاب شاخه کانونی.
10. تعیین گیت صریح برای Netlify Production: فقط Commit دارای CI، replay، preview acceptance و release manifest.
11. Preview مستقل برای shooting با هویت بصری فعلی و Tenant درست؛ پیش از ساخت آن، SSO و deploy trigger باید بررسی شوند.
12. ماتریس قابلیت‌ها از UI route تا API، permission، RLS، table و ذخیره/بازیابی.

## 8. مرز اقدام و نتیجه

در این ممیزی:
- فقط GitHub، Netlify و Supabase به‌صورت خواندنی بررسی شدند.
- هیچ SQL mutation، migration، داده‌نویسی یا تغییر policy/grant انجام نشد.
- هیچ Git merge، rebase، force-push، PR یا branch protection تغییر نکرد.
- هیچ Netlify deploy، env update یا domain change انجام نشد.
- هیچ Agent Runner اجرا نشد.

**نتیجه:** شواهد برای انتخاب شاخه نهایی هنوز کافی نیست. Integration به‌علت CI و replay ناموفق، و main به‌علت اختلاف 420 commit با Integration، هیچ‌کدام بدون مرحله تطبیق و تأیید نباید به‌تنهایی نسخه انتشار تیراندازی تلقی شوند.
