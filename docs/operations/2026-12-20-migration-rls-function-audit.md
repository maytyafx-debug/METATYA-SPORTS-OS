# ممیزی تطبیق Migration، RLS و توابع حساس — 2026-12-20

**نوع اجرا:** فقط‌خواندنی؛ بدون SQL mutation  
**پروژه Supabase:** `megbqtoihsuouiaxpifl`  
**شاخه کد بررسی‌شده:** `integration/sports-os-unified-v1`  
**شاخه ثبت گزارش:** `chore/system-source-of-truth-governance-v1`

## 1) نتیجه اجرایی

این بررسی نشان داد که وضعیت دیتابیس زنده و فایل‌های Migration در شاخه‌ها هنوز یک زنجیره قابل بازتولید و اثبات‌شده تشکیل نمی‌دهند.

- Migration ledger زنده 70 نسخه ثبت‌شده دارد.
- چهار فایل Migration مربوط به PR111 در Integration وجود دارند.
- همان چهار فایل با همان مسیر دقیق در `main` و شاخه انتشار تیراندازی پیدا نشدند.
- چهار نسخه ثبت‌شده PR111 در ledger با prefix نسخه فایل‌های موجود در Integration یکسان نیستند؛ ledger از نسخه‌های `20261220095836` تا `20261220095844` استفاده می‌کند، درحالی‌که نام فایل‌ها با `20261219130000` تا `20261219170000` شروع می‌شود. نام ledger، نام فایل اولیه را نگه داشته است.
- Migration پیش‌نیاز `complete_shared_team_results_foundation` در ledger وجود دارد، اما فایل با مسیر و نام دقیق مورد انتظار در Integration، main و شاخه انتشار پیدا نشد. این به معنی اثبات نبودن هر نسخه/نام جایگزین در کل repository نیست؛ فهرست کامل Git tree از ابزار موجود در این ممیزی قابل دریافت نبود.

**نتیجه:** اجرای Migrationها در دیتابیس ثبت شده، اما بازتولید دقیق schema از هر یک از شاخه‌های بررسی‌شده هنوز اثبات نشده است. این مهم‌ترین مانع پیش از هر ادغام یا انتشار است.

## 2) تطبیق چهار Migration مربوط به PR111

| فایل در Integration | Integration | main | شاخه انتشار تیراندازی | ledger زنده |
|---|---|---|---|---|
| `20261219130000_unified_people_honors_identity_workflow.sql` | موجود | مسیر دقیق پیدا نشد | مسیر دقیق پیدا نشد | version `20261220095836`، name مطابق فایل |
| `20261219143000_auto_membership_numbers.sql` | موجود | مسیر دقیق پیدا نشد | مسیر دقیق پیدا نشد | version `20261220095839`، name مطابق فایل |
| `20261219160000_member_identity_documents_workflow.sql` | موجود | مسیر دقیق پیدا نشد | مسیر دقیق پیدا نشد | version `20261220095842`، name مطابق فایل |
| `20261219170000_athlete_honor_submissions_and_record_requests.sql` | موجود | مسیر دقیق پیدا نشد | مسیر دقیق پیدا نشد | version `20261220095844`، name مطابق فایل |

SHA فایل‌ها در Integration:
- unified people/honors: `1682aaae12ac84ede7f453f5f4db24af1666f104`
- auto membership numbers: `50d3eca381a8224af65033ba24ee84303ad56639`
- identity documents: `deeea5b504a2ebfa500654e47d81c2aa83f46f11`
- honor submissions/record requests: `4326774b29427de08281ac12e23383ee1ed6662c`

### Migration پیش‌نیاز نتایج تیمی

Ledger زنده این مورد را ثبت کرده است:
- version: `20261219193339`
- name: `complete_shared_team_results_foundation`

اما مسیر دقیق زیر در Integration، main و شاخه انتشار با پاسخ Not Found برگشت:
`supabase/migrations/20261219193339_complete_shared_team_results_foundation.sql`

جست‌وجوی متنی GitHub نیز نتیجه‌ای نداد؛ با توجه به محدودیت indexing، این جست‌وجو به‌تنهایی اثبات نبودن فایل نیست. باید Git tree کامل یا commit اصلی Migration بازیابی شود.

## 3) وضعیت داده دو Tenant

شمارش دوباره روی جدول‌های اصلی انجام شد:

| Tenant | اعضا | افتخارات | نتایج | رویدادها |
|---|---:|---:|---:|---:|
| `ilam-shooting` | 19 | 8 | 7 | 7 |
| `ilam-sports-board` | 21 | 5 | 0 | 3 |

این دو Tenant شناسه‌های مستقل دارند. هیچ داده‌ای تغییر نکرد و هیچ رکورد آزمایشی ایجاد نشد.

## 4) بررسی توابع SECURITY DEFINER و دسترسی واقعی

خروجی مستقیم PostgreSQL برای توابع `SECURITY DEFINER` و EXECUTE privilegeها با هشدارهای Security Advisor تطبیق داده شد:

- 10 تابع برای `anon` قابل اجرا هستند؛ این‌ها توابع عمومی خواندنی مانند feed، فهرست عمومی، کاتالوگ، دسترسی عمومی به افتخارات و امکانات‌اند.
- 24 تابع برای `authenticated` قابل اجرا هستند؛ این مجموعه علاوه بر توابع عمومی، شامل عملیات مدیریتی است.
- توابع trigger/audit و بعضی توابع داخلی فقط برای `service_role` (به‌علاوه نقش‌های داخلی Postgres/Supabase) قابل اجرا هستند؛ بنابراین نباید همه هشدارها را یکسان و به‌عنوان مجوز عمومی تلقی کرد.
- توابع بررسی‌شده دارای `search_path` صریح هستند؛ مقدار آن‌ها در کاتالوگ ثبت شده است. تابع `update_sports_content` از `search_path=public` استفاده می‌کند و باید در بازبینی نهایی از نظر وابستگی به اشیای schema و ایمنی تغییرات محتوا جداگانه بررسی شود.

### نمونه کنترل‌های مثبت مشاهده‌شده

توابع زیر به‌صورت مستقیم خوانده شدند و کنترل هویت/عضویت Tenant در بدنه آن‌ها دیده شد:
- `review_sports_member_identity`: احراز هویت، عضویت فعال owner/admin در همان Tenant، الزام تأیید مدرک هویتی و در موارد لازم رضایت سرپرست پیش از فعال‌سازی.
- `review_sports_member_identity_document`: احراز هویت و عضویت فعال owner/admin در Tenant سند.
- `review_sports_member_record_change_request`: احراز هویت و عضویت فعال owner/admin در Tenant درخواست؛ محدودسازی نوع/مقدار فیلدهای قابل اصلاح و ثبت تصمیم.
- `set_sports_announcement_publication`: احراز هویت، فعال بودن Tenant و عضویت owner/admin در همان Tenant پیش از انتشار.
- `set_sports_member_status`: احراز هویت و عضویت owner/admin؛ تابع اجازه فعال‌سازی مستقیم نمی‌دهد و فعال‌سازی را به بررسی هویت واگذار می‌کند.
- `get_public_sports_honors_v2`: خروجی عمومی را به Tenant فعال، افتخار تأییدشده و منتشرشده، عدم لغو رضایت و رضایت سرپرست در صورت خردسال بودن محدود می‌کند.

این شواهد مثبت، جایگزین آزمون منفی با نقش‌های واقعی یا بازبینی همه توابع نیستند.

### تابع نیازمند بازبینی تکمیلی

`update_sports_content`:
- برای `authenticated` قابل اجرا و `SECURITY DEFINER` است.
- در بدنه، `auth.uid()`، Tenant فعال، عضویت owner/admin همان Tenant و reason اجباری بررسی می‌شود.
- برای event و result برخی فیلدها را به‌روزرسانی می‌کند و revision ثبت می‌کند.
- بااین‌حال، امکان تغییر `is_public` در همان تابع وجود دارد؛ باید با چرخه انتشار/تأیید نتایج و نیاز محصول تطبیق داده شود تا مسیر انتشار موازی و خارج از workflow اصلی ایجاد نشود.
- هیچ تغییری در این تابع انجام نشده است.

## 5) RLS و جدول‌های بدون Policy

Advisor پنج جدول RLS-enabled بدون policy را گزارش می‌کند:
- `data_bank`
- `finance_ledger`
- `monetization_opportunities`
- `sports_content_revisions`
- `sports_membership_counters`

برای دو جدول مرتبط با Sports OS:
- `sports_content_revisions` از تابع `update_sports_content` با SECURITY DEFINER برای درج revision استفاده می‌کند؛ نبود policy می‌تواند intentional default-deny برای دسترسی مستقیم باشد.
- `sports_membership_counters` در مسیر تخصیص شماره عضویت استفاده می‌شود؛ تابع `assign_sports_membership_number` در خروجی کاتالوگ فقط برای service_role قابل اجرا بود. نبود policy ممکن است intentional باشد.

بنابراین این دو مورد فعلاً **یافته نیازمند تأیید طراحی** هستند، نه نقص قطعی. نباید برای خاموش کردن هشدار، policy عمومی اضافه شود.

### Policyهای فعلی `sports_honors`

هفت policy ثبت شده:
- مدیر: INSERT، SELECT و UPDATE برای authenticated owner/admin در همان Tenant.
- ورزشکار: INSERT و UPDATE فقط پرونده pending خودش با قیود consent، عدم انتشار و تطبیق هویت.
- ورزشکار: SELECT پرونده خودش.
- anon: SELECT از مسیر helper `private.can_read_public_sports_honor(id)`.

سه policy برای SELECT در نقش‌های متفاوت/شرایط مختلف وجود دارند. Advisor مورد multiple permissive policy را گزارش می‌کند؛ این وضعیت باید از نظر هم‌پوشانی واقعی برای authenticated و رفتار OR شدن policyها بازبینی شود. صرف شمارش policyها اثبات آسیب‌پذیری نیست.

## 6) تصمیم‌های اصلاحی — فعلاً بدون تغییر زنده

1. فایل چهار Migration PR111 در شاخه مرجع آینده باید با SHA و ledger نسخه‌بندی‌شده ثبت شود؛ تغییر نام یا بازنویسی تاریخچه Migration ممنوع.
2. فایل منبع Migration پیش‌نیاز shared team results باید از commit/PR اصلی بازیابی شود؛ تا آن زمان نباید Migration مشابه جدیدی ساخته یا اجرا شود.
3. برای `update_sports_content` باید تصمیم محصولی روشن شود که آیا انتشار event/result باید از همین تابع مجاز باشد یا صرفاً از lifecycle API اختصاصی عبور کند.
4. Policyهای `sports_honors` با آزمون نقش‌ها و Tenantهای جدا بررسی شوند؛ policyهای هم‌پوشان حذف نشوند مگر اینکه رفتار معادل با شواهد اثبات شود.
5. برای جدول‌های بدون policy، grants و مسیرهای caller بررسی شوند؛ policy جدید فقط در صورت نیاز واقعی طراحی شود.
6. فایل Inventory جاری پس از بازیابی کامل Migrationها با ledger زنده بازتولید شود؛ snapshotهای تاریخی حفظ شوند.

## 7) مرز اجرا

- تمام queryها فقط SELECT/خواندنی بودند.
- هیچ Migration اجرا یا اصلاح نشد.
- هیچ policy، grant، function یا داده‌ای تغییر نکرد.
- هیچ merge، PR، deploy یا تغییر تنظیمات انجام نشد.
- Agent Runner اجرا نشد.

**وضعیت پذیرش:** تطبیق کامل Migrationها هنوز تأییدنشده است؛ چهار فایل PR111 در Integration موجودند، اما زنجیره کامل Migration پیش‌نیاز تیمی هنوز از Git به‌طور قابل بازتولید بازیابی نشده است.
