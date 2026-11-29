# ممیزی یکپارچه End-to-End سامانه مدیریت ورزشی استان ایلام

**تاریخ snapshot:** 2026-11-28  
**مخزن:** `maytyafx-debug/METATYA-SPORTS-OS`  
**شاخه ممیزی:** `security/parallel-hardening-prep-20261126`  
**Commit مبنا:** `274e10191daaae469682a7d06ff124334283e591`  
**PR مرتبط:** [#37](https://github.com/maytyafx-debug/METATYA-SPORTS-OS/pull/37)  
**دیتابیس:** Supabase project `megbqtoihsuouiaxpifl` — PostgreSQL 17.11  
**نوع ممیزی:** بررسی منبع کد، ساختار زنده دیتابیس، Migration ledger، وضعیت CI و metadata استقرار؛ بدون تغییر Production.

> این سند snapshot شواهد است، نه گواهی آمادگی Production. «وجود کد» به معنی «قابلیت عملیاتی» نیست. هیچ درصد پیشرفتی تخمین زده نشده است.

## 1. خلاصه مدیریتی

سامانه یک هسته واقعی اولیه دارد: احراز هویت، عضویت سازمانی، انتخاب Tenant، اعضا، رویدادها، نتایج، پروفایل‌های تخصصی، درگاه عمومی، اطلاعیه‌ها، فهرست عمومی، افتخارات، امکانات و رزرو، گزارش‌های تجمیعی و بخشی از ماژول والیبال در کد موجودند.

بااین‌حال محصول کامل یا آماده بهره‌برداری نیست. موانع اصلی:

1. **اختلاف مخزن و دیتابیس:** 60 فایل Migration در شاخه ممیزی در برابر 49 نسخه در Ledger زنده؛ 11 فایل مخزن در Ledger نیستند. منبع نسخه زنده 20261128051545 بازیابی و byte-for-byte با Ledger تطبیق داده شده است.
2. **ماژول والیبال روی دیتابیس زنده حاضر نیست:** API و صفحه آن وجود دارند، اما جدول‌های `sports_volleyball_*` و helper وابسته در دیتابیس زنده وجود ندارند.
3. **رمزگذاری اطلاعات خصوصی هنوز end-to-end عملیاتی نیست:** Migrationهای جدید و RPCهای موردنیاز در Ledger زنده نیستند؛ جدول legacy در schema عمومی قرار دارد و RPCهای جدید در دیتابیس وجود ندارند؛ کلیدهای لازم در Netlify site بررسی‌شده ثبت نشده‌اند.
4. **بازیابی Backup اثبات نشده:** فایل/گزارش موجود جایگزین Restore واقعی PostgreSQL 17 و تطبیق داده نیست.
5. **CI فعلی نتیجه فنی قابل استناد نداده:** دو Workflow شکست خورده‌اند، اما Jobها Step اجراشده یا log ندارند؛ بنابراین TypeScript، lint، test، audit، build و Migration Replay در این اجراها ارزیابی نشده‌اند.
6. **چند نقص تجربه کاربری و تغییر سازمان:** ورود موفق به مسیر درگاه عمومی می‌رود؛ در برخی صفحات هنگام تغییر Tenant، داده قبلی پاک یا درخواست‌های قبلی لغو نمی‌شود.
7. **دامنه محصول از MVP بزرگ‌تر است:** امور مالی، بیمه، پرداخت، آموزش/تمرین، حضور و غیاب، مدیریت عمومی تیم و تخصیص چندنفره مربیان، اسناد، اعلان‌ها و مدیریت اشتراک هنوز کامل پیاده‌سازی نشده‌اند.

**نتیجه:** وضعیت فعلی «هسته اولیه با چند ماژول جزئی/نیمه‌کامل و موانع انتشار» است؛ نه سامانه عملیاتی کامل.

## 2. مقیاس و سطح بررسی

| مورد | شمارش در شاخه ممیزی |
|---|---:|
| صفحات `page.tsx` | 27 |
| API routeها | 40 |
| فایل‌های Migration | 60 |
| فایل‌های آزمون `tests/` | 35 |
| Supabase tables در تمام schemaهای فهرست‌شده | 79 |
| Migrationهای ثبت‌شده در دیتابیس زنده | 49 |
| Supabase Edge Function | 0 |
| Supabase development branch | 0 |

فایل‌های آزمون شامل تست‌های Node، assertionهای catalog و SQL integration هستند. وجود فایل SQL یا تست در مخزن به معنی اجرای موفق آن نیست. در این ممیزی هیچ مرورگر E2E واقعی اجرا نشد.

## 3. ماتریس قابلیت‌های محصول

وضعیت‌ها:
- **پایه موجود:** کد و/یا جدول زنده وجود دارد، اما پذیرش عملیاتی کامل نشده.
- **نیمه‌کامل:** بخشی از workflow موجود است و بخش‌های مهم باقی مانده.
- **در انتظار Migration/پیکربندی:** کد به اجزایی وابسته است که در دیتابیس/محیط زنده حاضر نیستند.
- **طراحی/Backlog:** الزام یا معرفی محصول وجود دارد، اما workflow قابل اتکا مشاهده نشد.
- **اثبات‌نشده:** شواهد runtime یا پذیرش لازم موجود نیست.

| حوزه | شواهد فعلی | وضعیت | کار باقی‌مانده |
|---|---|---|---|
| ورود، خروج و بازیابی رمز | صفحات Login، Forgot/Reset، Supabase Auth و Middleware | پایه موجود / نیازمند اصلاح | اصلاح مقصد پس از ورود، تست نشست و بازیابی، تنظیم محافظت گذرواژه افشاشده |
| هسته Tenant و عضویت | `sports_tenants`، `sports_tenant_memberships`، `resolveTenant`، API فهرست عضویت | پایه موجود | تست دو کاربر/دو Tenant، نقش‌های واگذارشده و آزمون منفی بین‌سازمانی |
| انتخاب سازمان فعال | انتخاب Tenant در داشبورد و چند صفحه؛ ذخیره آخرین Tenant در localStorage در داشبورد اصلی | نیمه‌کامل | پاک‌سازی یکنواخت state، لغو درخواست قبلی، کنترل race condition و آزمون مرورگر |
| RBAC | ماتریس محدود در `lib/tenancy/permissions.ts` و guardهای route/RLS | نیمه‌کامل | ماتریس رسمی نقش/قابلیت برای هر API و صفحه؛ تفکیک دسترسی Tenant/Team/Event/Record؛ هماهنگ‌سازی نقش staff و coach |
| اعضا و ورزشکاران | جدول و API دریافت/ایجاد عضو؛ history و self-service | نیمه‌کامل | چرخه کامل ویرایش/غیرفعال‌سازی، deduplication، اصلاح اطلاعات، رضایت سرپرست و آزمون دسترسی |
| مربیان و داوران | جدول‌های پروفایل مربی/داور و API ایجاد/ویرایش متخصص در شاخه | نیمه‌کامل / بخشی در انتظار Migration | API دریافت و صفحات مدیریتی کامل، اعتبار مدارک، سوابق، ارزیابی و تخصیص به تیم/رویداد |
| تخصیص مربیان و کارکنان به تیم | الزام معماری و مدل چندنفره/تاریخچه‌دار تأیید شده | طراحی / پیاده‌سازی تأییدنشده | مدل مشترک Team Staff، سرمربی، کمک‌مربی، مسئول تیم، بازه اعتبار و تاریخچه |
| تیم‌های عمومی و تمرین | جدول/route عمومی تیم و برنامه تمرین در فهرست زنده مشاهده نشد؛ تیم‌های والیبال فقط در Migration پیشنهادی هستند | طراحی / ناقص | مدل عمومی تیم، گروه تمرینی، عضویت، مربیان، برنامه و حضور و غیاب |
| رویدادها و نتایج عمومی | جدول و API اعضا/رویداد/نتیجه، انتشار عمومی | پایه موجود | چرخه مسابقه، ثبت‌نام، شرایط احراز، ظرفیت، تأیید نتیجه و انتشار نهایی |
| ماژول والیبال | صفحه و 9 مسیر API تخصصی، منطق امتیازدهی و تست‌ها در مخزن | کد موجود / دیتابیس زنده غایب | Migration والیبال، RPCها، RLS، replay و آزمون تراکنشی در PostgreSQL 17 |
| ماژول فوتبال | صفحه `/football/dashboard` از API عمومی اعضا و رویدادها استفاده و داده را با رشته فوتبال فیلتر می‌کند | نمونه اولیه، نه ماژول کامل | تیم، فهرست، مربیان، مسابقه، ترکیب، نتایج، جدول، داوری و workflow اختصاصی |
| درگاه عمومی | صفحات `/portal` و `/public`، فید عمومی، اطلاعیه، دایرکتوری، کاتالوگ، درخواست‌ها | پایه موجود / چند مسیر موازی | تعیین مسیر canonical، آزمون انتشار/لغو انتشار و پذیرش موبایل/دسترس‌پذیری |
| تالار افتخارات و Honors | دو مسیر/مدل `sports_hall_of_fame` و `sports_honors`، API و کنترل رضایت/سرپرست | پایه موجود / هم‌پوشانی دامنه | تعیین مرز دو مدل، چرخه تأیید، اصلاح/لغو رضایت و تست عمومی |
| اماکن و رزرو | جدول‌های facilities، bookings، hours، blocks و APIهای مدیریتی/عمومی | پایه موجود | تست هم‌زمانی و جلوگیری قطعی از رزرو متداخل، timezone، چرخه تأیید و E2E |
| استعدادیابی | صفحه تحلیلی مبتنی بر اعضا، رویدادها و نتایج موجود | اولیه و عمدتاً خواندنی | ارزیابی مستند، معیار رشد، نظر مربی، برنامه توسعه و رضایت/سرپرست |
| گزارش‌ها | API تجمیعی JSON و CSV و صفحه گزارش | نیمه‌کامل | تست نقش و دو Tenant، گزارش‌های مالی/تخصصی، Excel/PDF و چاپ امن |
| امور مالی و شهریه | جدول legacy `finance_ledger` بدون Policy؛ API/چرخه کامل مالی مشاهده نشد | آماده استفاده نیست | دفترکل tenant-scoped، نقش مالی، اسناد، صورتحساب، دریافت/پرداخت، تطبیق، رسید، برگشت و ممیزی |
| بیمه و پرونده پزشکی | workflow/جدول/API کامل در شاخه ممیزی مشاهده نشد | طراحی/Backlog | مدل داده، دسترسی بسیار محدود، رضایت، نگهداری و ممیزی |
| اسناد، مکاتبات و جلسات | صفحه/route عملیاتی کامل مشاهده نشد | طراحی/Backlog | شماره‌گذاری، ارجاع، مهلت، تأیید، نسخه‌بندی و بایگانی |
| اموال و تجهیزات | workflow و جدول تخصصی قابل تأیید مشاهده نشد | طراحی/Backlog | دارایی، تحویل، تعمیر، نگهداری و ممیزی |
| اعلان و ارتباطات | جدول/سرویس ارسال و delivery log قابل تأیید مشاهده نشد | طراحی/Backlog | ترجیحات و رضایت، قالب، SMS/Email/Telegram، retry و پایش |
| مدیریت اشتراک SaaS | صفحه معرفی معماری وجود دارد؛ مدل اجرایی پلن/اشتراک/صورتحساب مشاهده نشد | طراحی/Backlog | پلن، محدودیت، دوره، فعال‌سازی، تمدید، تعلیق و صورتحساب |
| مدیریت مرکزی پلتفرم | `/platform` صفحه معرفی معماری است؛ control plane عملیاتی کامل اثبات نشد | معرفی/طراحی | مدیریت سازمان‌ها، کاربران، feature flags، پشتیبانی زمان‌دار و audit |
| یکپارچه‌سازی و API Hub | Edge Function ثبت‌شده وجود ندارد؛ workflow اتصال بیرونی کامل مشاهده نشد | طراحی/Backlog | API keys، webhooks، rate limits، adapterها و گزارش خطا |
| Backup/Restore و تداوم خدمت | مستندات و فایل Backup وجود دارد؛ Restore واقعی اثبات نشده | مانع انتشار | Restore در PostgreSQL 17 ایزوله، تطبیق schema/ledger/row counts و بازیابی فایل‌ها |
| امنیت، حریم خصوصی و ممیزی | RLS، API guards، history و بخشی از privacy tests موجودند | نیمه‌کامل | تست منفی runtime، تکمیل audit سراسری، consent lifecycle و کمینه‌سازی service_role |
| UX موبایل، RTL و دسترس‌پذیری | طراحی RTL و CSS responsive در کد | اثبات‌نشده | آزمون دستگاه واقعی، keyboard، screen reader، فرم‌ها و مرورگرهای مختلف |

## 4. یافته‌های قطعی UI و Tenant Switching

### 4.1 مقصد اشتباه پس از ورود
در `app/login/page.tsx` ورود موفق با `router.replace("/portal")` تمام می‌شود. مسیر `/portal` در همین مخزن درگاه عمومی است؛ داشبورد مدیریتی در `/` قرار دارد. مقصد ورود باید طبق نقش/نوع حساب تعیین شود و نباید کاربر مدیریت را ناخواسته به سایت عمومی بفرستد.

### 4.2 داده قدیمی در پنل ورزشکار هنگام تغییر سازمان
در `app/portal/account/page.tsx` انتخاب Tenant فقط `tenantId` را تغییر می‌دهد؛ stateهای `member`، `requests`، `competitionResults` و `linked` قبل از پاسخ Tenant جدید پاک نمی‌شوند. در نتیجه داده قبلی می‌تواند در فاصله بارگذاری یا هنگام خطا همچنان نمایش داده شود. درخواست‌های قبلی نیز لغو/نسخه‌بندی نشده‌اند.

### 4.3 رقابت درخواست‌ها در داشبورد اصلی
در `app/page.tsx` آرایه‌ها هنگام تغییر سازمان پاک می‌شوند، اما `loadData` درخواست‌های قبلی را abort یا با شناسه نسل درخواست کنترل نمی‌کند؛ پاسخ دیررس Tenant قبلی می‌تواند پس از تغییر سازمان state را بازنویسی کند.

### 4.4 صفحات تحلیلی و رشته‌ای
در `app/talent-development/page.tsx` بارگذاری با شناسه Tenant انجام می‌شود، اما درخواست قدیمی لغو یا stale-guard نمی‌شود. در `app/volleyball/page.tsx` بخشی از state هنگام تغییر سازمان پاک می‌شود، ولی درخواست‌های در حال اجرا همچنان می‌توانند دیرتر state را تغییر دهند.

**اقدام لازم:** یک Tenant Data Controller مشترک با پاک‌سازی اتمیک، AbortController یا request-generation guard، نمایش loading/empty/error وابسته به Tenant، و تست تغییر سریع A→B و A→B→A. هیچ داده خصوصی نباید پیش از تأیید پاسخ Tenant جدید نمایش داده شود.

## 5. API و دسترسی

- در 40 API route بررسی‌شده، مسیرهای اصلی سازمانی از `resolveTenant` استفاده می‌کنند و درخواست‌های tenant-scoped با `tenant_id` محدود می‌شوند.
- `resolveTenant` هویت را از نشست سرور می‌گیرد، عضویت فعال و Tenant فعال را بررسی می‌کند و در نبود انتخاب صریح، عضویت چندسازمانی را با پاسخ 409 مدیریت می‌کند.
- APIهای عمومی از RPCهای محدودشده با Tenant slug استفاده می‌کنند؛ فید عمومی از `no-store` استفاده نمی‌کند و cache عمومی کوتاه‌مدت دارد که برای محتوای منتشرشده قابل قبول است، اما باید رفتار انتشار/لغو انتشار E2E بررسی شود.
- APIهای اعضا/رویداد/نتیجه و رزرو، سرور-side authorization و RLS را ترکیب می‌کنند.
- مدل permission فعلی فقط قابلیت‌های پایه اعضا/رویداد/نتیجه را تعریف می‌کند؛ بعضی routeها role set جداگانه دارند (برای نمونه facilities، staff را مدیر محسوب می‌کند). این اختلاف باید به یک ماتریس واحد تبدیل شود.
- منوی داشبورد تمام ماژول‌ها را نمایش می‌دهد؛ برخی ماژول‌ها در همان کد با وضعیت «نیازمند تکمیل» یا «در نقشه اجرا» مشخص شده‌اند. نمایش منو نباید با داشتن مجوز یا عملیاتی بودن اشتباه گرفته شود.
- مسیرهای عمومی ثبت درخواست، رضایت تماس و کنترل‌های سرپرست برای افراد زیر سن قانونی دارند؛ آزمون واقعی abuse/rate-limit و lifecycle رضایت هنوز لازم است.

## 6. وضعیت زنده دیتابیس و Migration reconciliation

### 6.1 شمارش و اختلاف
- فایل Migration در شاخه ممیزی پس از بازیابی منبع تاریخی: **60**
- نسخه‌های Ledger زنده: **49**
- فایل‌های مخزن که در Ledger نیستند: **11**
- نسخه زنده بدون فایل منبع هم‌نسخه در مخزن: **0** (منبع 20261128051545 از PostgreSQL logs بازیابی و در مخزن ثبت شد)
- بنابراین 48 نسخه تطبیق شماره‌ای دارند؛ این تطبیق به‌تنهایی برابری DDL یا اجرای کامل اثر Migration را ثابت نمی‌کند.

### 6.2 یازده Migration موجود در مخزن ولی غایب از Ledger زنده

| نسخه | فایل |
|---|---|
| 20261119120000 | `20261119120000_sports_tenant_security_alignment.sql` |
| 20261119150000 | `20261119150000_sports_member_history_hardening.sql` |
| 20261119180000 | `20261119180000_010_volleyball_operational_module.sql` |
| 20261119200000 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` |
| 20261128110000 | `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql` |
| 20261128133000 | `20261128133000_member_private_authenticated_write_rpc.sql` |
| 20261128150000 | `20261128150000_member_private_service_role_minimal_acl.sql` |
| 20261128170000 | `20261128170000_specialist_profile_audit_private_redaction.sql` |
| 20261128183000 | `20261128183000_create_specialist_encrypted_atomic_rpc.sql` |
| 20261128190000 | `20261128190000_update_specialist_encrypted_atomic_rpc.sql` |
| 20261128195000 | `20261128195000_specialist_private_column_acl_hardening.sql` |

این Migrationها نباید به‌صورت دسته‌ای روی Production اجرا یا با دستکاری Ledger «اجراشده» علامت‌گذاری شوند. چهار Migration قدیمی 19120000 تا 19200000 وابستگی‌های زیرساخت Tenant، history و Volleyball دارند. هفت Migration جدید 28110000 تا 28195000 مسیر رمزگذاری و سخت‌سازی خصوصی را گسترش می‌دهند.

Migration قدیمی 19120000 با schema زنده سازگار نیست: جدول `public.sports_member_private` از قبل وجود دارد و ستون `phone` ندارد، اما این Migration پس از `CREATE TABLE IF NOT EXISTS` یک INSERT با ستون `phone` اجرا می‌کند؛ بنابراین اجرای بدون اصلاح آن در وضعیت فعلی با خطای ستون ناموجود متوقف می‌شود. helper موردنیاز والیبال نیز در دیتابیس زنده وجود ندارد. راهکار forward-only و جزئیات وابستگی‌ها در سند تطبیق Migration ثبت شده است.

### 6.3 بازیابی منبع Migration زنده 20261128051545
نسخه `20261128051545` با نام `sports_member_history_acl_and_private_member_table` در Ledger زنده وجود دارد. منبع SQL دقیق آن از PostgreSQL logs در timestamp `2026-11-28 05:15:45.255 UTC` بازیابی و در فایل `supabase/migrations/20261128051545_sports_member_history_acl_and_private_member_table.sql` ثبت شد؛ سپس متن فایل با آرایه `statements` در Ledger زنده، با طول 3047 بایت، byte-for-byte برابر تأیید شد. این فایل منبع تاریخی است و نباید با Migrationهای 28110000 به بعد یکی فرض شود.

### 6.4 اختلاف مهم sidecar اطلاعات خصوصی
بررسی catalog زنده نشان داد:
- schema به نام `private` وجود دارد، اما `private.sports_member_private` و helper `private.has_active_tenant_role(uuid,text[])` وجود ندارند.
- `public.sports_member_private` وجود دارد و ستون‌های آن شامل `birth_date`، `phone_encrypted` و `national_id_encrypted` است؛ این جدول قدیمی با sidecar رمزگذاری‌شده جدید یکسان نیست.
- RPCهای `public.get_sports_member_private_envelope` و `public.upsert_sports_member_private_envelope` وجود ندارند.
- جدول `sports_members` همچنان ستون‌های `phone` و `birth_date` دارد و `sports_athlete_profiles` نیز ستون‌های `phone` و `birth_date` دارد.
- `service_role` در snapshot زنده privilegeهای SELECT/INSERT/UPDATE/DELETE روی `sports_members`، `sports_member_history`، `sports_member_private`، `sports_athlete_profiles` و `sports_specialist_profile_history` دارد.
- بنابراین سخت‌سازی 28110000 تا 28195000 در دیتابیس زنده اجرا نشده و API رمزگذاری جدید تا تکمیل زنجیره، secretها و آزمون‌های نقش/tenant عملیاتی محسوب نمی‌شود.

نتیجه: API جدید رمزگذاری‌شده در PR37 به RPCهایی وابسته است که در دیتابیس زنده حاضر نیستند. تا پیش از forward reconciliation، تست ایزوله و ثبت کلیدهای محیطی، این قابلیت را نباید عملیاتی اعلام کرد.

### 6.5 RLS و Security Advisor
- 3 جدول public با RLS روشن ولی بدون Policy شناسایی شدند: `data_bank`، `finance_ledger` و `monetization_opportunities`. برای anon و authenticated مجوز SELECT/INSERT مشاهده نشد؛ `service_role` مجوز SELECT دارد. این‌ها جدول‌های legacy غیرورزشی‌اند و در این ممیزی تغییری در آن‌ها انجام نشده است.
- Security Advisor ده تابع SECURITY DEFINER قابل اجرا برای anon و یازده تابع قابل اجرا برای authenticated گزارش می‌کند. این مجموعه شامل RPCهای فید/دایرکتوری/امکانات/ثبت درخواست عمومی است؛ هشدار Advisor به‌تنهایی آسیب‌پذیری را ثابت نمی‌کند. هر تابع باید از نظر tenant filter، auth.uid، consent، rate limit، search_path و خروجی بررسی شود.
- تابع `set_sports_facility_weekly_hours` برای authenticated قابل اجرا و برای anon غیرقابل اجرا گزارش شده است؛ مسیر API نیز پیش از RPC نقش را بررسی می‌کند. تست direct-RPC منفی لازم است.
- Auth Advisor: محافظت در برابر گذرواژه‌های افشاشده غیرفعال است.
- Performance Advisor: 37 کلید خارجی بدون covering index و 35 ایندکس استفاده‌نشده گزارش شده‌اند. ایندکس‌های «استفاده‌نشده» نباید بدون دوره مشاهده ترافیک و تحلیل query حذف شوند.
- Health Advisor در snapshot فعلی finding گزارش نکرد.

### 6.6 Storage
دو bucket زنده مشاهده شد و هر دو private هستند:
- `sports-honors`: حداکثر 8 MiB، allowlist تصویر و PDF.
- `paid-packs`: حداکثر 20 MiB، HTML/PDF/XLSX.

کد آپلود تالار افتخارات بررسی امضای واقعی فایل و مسیر tenant-bound دارد. آزمون‌های runtime واقعی cross-tenant و signed URL هنوز اجرا نشده‌اند. مسیر امن و کامل دانلود اسناد خصوصی PDF هنوز باید به‌صورت مستقل طراحی و آزموده شود.

## 6.7 برنامه تطبیق Migration

نسخه زنده `20261128051545` در ابتدا فاقد فایل منبع در شاخه ممیزی بود؛ SQL آن از PostgreSQL logs بازیابی و با آرایه `statements` در Ledger زنده byte-for-byte تطبیق داده شد. فایل تاریخی اکنون در مخزن ثبت شده است. 11 Migration دیگر همچنان در Ledger زنده ثبت نشده‌اند.

جزئیات 49 ردیف Ledger، 11 نسخه ثبت‌نشده در مخزن، منبع بازیابی‌شده 51545، وابستگی هر Migration و اثرهای catalog زنده در سند جداگانه ثبت شده است:
`docs/MIGRATION_FORWARD_RECONCILIATION_2026-11-28.md`.

## 7. آزمون، CI و کیفیت انتشار

### 7.1 تست‌های موجود
- Node tests: مجوز Tenant، رمزنگاری/اعتبارسنجی/bytea، قرارداد حریم خصوصی، گزارش، Storage، کاتالوگ، Hall of Fame و امتیازدهی والیبال.
- SQL assertions/integration: Migration replay، RLS، Tenant hierarchy، والیبال، Storage، RPC خصوصی و history.
- اجرای محلی مستقل قبلی: 14 تست مربوط به crypto/validation/bytea/tenant permissions موفق؛ آزمون مستقل Hall of Fame upload نیز 2 تست موفق داشت. این نتایج suite کامل پروژه نیستند.
- هیچ مرورگر E2E، تست واقعی دو حساب/دو Tenant، یا تست Storage role-behavior در این snapshot اجرا نشده است.

### 7.2 CI فعلی
برای آخرین commit دارای workflow بررسی‌شده در این snapshot، `215c710c9ff726eae344a06975b7cb0fd7968a86`:
- CI: run `46147414408` — failure
- Migration Replay: run `46147414407` — failure
- هر Job بدون Step اجراشده و بدون log قابل بررسی برگشته است.

بنابراین شکست فعلی را نمی‌توان به خطای TypeScript، تست، SQL یا Build نسبت داد؛ اما هیچ‌یک از آن مراحل نیز موفق اعلام نمی‌شود. اجرای مجدد کورکورانه یا ارتقای پلن/پرداخت بدون تصمیم جداگانه انجام نشود.

## 8. محیط Netlify و انتشار

Netlify site بررسی‌شده:
- Site: `6ac610fa-0350-4bf0-9938-5e4d1ac67aef`
- آخرین Production deploy خوانده‌شده: `6afd72a372f85b3032ff01f4` — state: ready
- branch: `feat/sports-os-integrated-management-v1`
- commit: `d14108c39058863c840a857c55df10c966131ae5`
- commit URL متعلق به مخزن `maytyafx-debug/ilam-shooting` است، نه مخزن `METATYA-SPORTS-OS`.

پس آماده بودن Deploy فعلی اثبات نمی‌کند که نسخه ممیزی‌شده Sports OS از همین مخزن در Production فعال است. منشأ Build و اتصال نهایی Git/Netlify باید پیش از Release قطعی شود.

در metadata متغیرهای همین Site فقط این چهار نام مشاهده شدند:
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `SPORTS_PUBLIC_TENANT_SLUG`

نام‌های زیر در فهرست این Site وجود نداشتند:
- `SUPABASE_SERVICE_ROLE_KEY` — برای مسیرهای server-side admin/provision لازم است.
- `SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION`
- `SPORTS_MEMBER_PRIVATE_KEY_V1` — برای رمزگذاری خصوصی جدید لازم‌اند.

هیچ مقدار secret در این ممیزی خوانده یا افشا نشده است. اتصال Netlify برای deploy فعلی فقط read-only بررسی شد؛ هیچ تنظیم یا deploy تغییر نکرد.

## 9. PRها و وضعیت ادغام

| PR | وضعیت ثبت‌شده | توضیح |
|---|---|---|
| #24 | Open / Draft / Unmerged | ادغام یکپارچه‌سازی محصول؛ 90 فایل تغییر، 231 commit؛ base: `feat/sports-os-complete-product-v1`، head: `integration/sports-os-unified-v1` |
| #37 | Open / Draft / Unmerged | سخت‌سازی اطلاعات خصوصی و آماده‌سازی restore drill؛ 63 فایل تغییر؛ base: `integration/sports-os-unified-v1`، head: `security/parallel-hardening-prep-20261126` |

PRها نباید با هم اشتباه گرفته شوند. PR37 بر پایه شاخه integration است و همچنان Draft است. هیچ Merge یا Production deploy در این ممیزی انجام نشد.

## 9.1 اصلاحات رابط کاربری پس از ممیزی

در همین شاخه، اصلاحات زیر ثبت شده‌اند:
- ورود مدیریتی پس از موفقیت به داشبورد داخلی `/` هدایت می‌شود، نه درگاه عمومی `/portal`.
- پنل ورزشکار هنگام تغییر سازمان، اطلاعات سازمان قبلی را پاک می‌کند و پاسخ دیررس را نادیده می‌گیرد.
- داشبورد اصلی، استعدادیابی و ماژول والیبال از شناسه درخواست و Tenant فعال برای جلوگیری از بازنویسی state با پاسخ قدیمی استفاده می‌کنند.
- پنج آزمون قراردادی به `tests/tenant-switch-stale-response-contract.test.ts` افزوده و به `test:security` متصل شده‌اند.

Read-back منبع کد و حضور آزمون‌ها انجام شده و 7 بررسی ایستای منبع موفق بوده‌اند. اجرای واقعی Node test، TypeScript، lint و build هنوز به‌دلیل نبود checkout/runtime پروژه در این محیط انجام نشده است؛ CI نیز برای commit نهایی هنوز نتیجه‌ای برنگردانده است.

## 10. اولویت‌بندی یکپارچه کارهای باقی‌مانده

### P0 — موانع انتشار و صحت داده
1. **تکمیل شد:** بازیابی منبع Migration زنده `20261128051545` و تطبیق byte-for-byte با Ledger؛ اکنون 60 فایل منبع در برابر 49 نسخه زنده وجود دارد و 11 فایل همچنان اجرا/ثبت نشده‌اند.
2. طراحی forward-only reconciliation برای 11 Migration غایب؛ اجرای کامل روی PostgreSQL 17 ایزوله، بدون دست‌کاری Production.
3. تکمیل زنجیره sidecar خصوصی، RPCها، ACL و cutover با حفظ داده legacy؛ آزمون منفی نقش‌ها و cross-tenant.
4. ثبت امن secretهای لازم در محیط درست Netlify؛ عدم استفاده از کلیدهای آزمایشی یا ثبت کلید در Git.
5. Restore واقعی Backup در PostgreSQL 17 ایزوله و تطبیق schema، ledger، داده‌ها و فایل‌های Storage.
6. رفع مانع GitHub Actions Runner و دریافت CI و Migration Replay با Step/log واقعی.
7. تعیین مخزن/branch مرجع Deploy و اثبات اینکه Preview/Production از همین مخزن و commit تأییدشده ساخته می‌شوند.

### P1 — صحت دسترسی و workflow
1. اصلاح مقصد پس از Login.
2. اصلاح Tenant switching با پاک‌سازی اتمیک و cancellation/request-generation در داشبورد، پنل ورزشکار، استعدادیابی و ماژول‌های رشته‌ای؛ هر صفحه باید با آزمون تغییر سریع Tenant پوشش داده شود.
3. تست browser دو Tenant، دو کاربر و نقش‌های owner/admin/staff/coach/referee/member.
4. یکسان‌سازی ماتریس RBAC و نمایش/مخفی‌سازی منو و عملیات براساس مجوز واقعی.
5. تکمیل ماژول‌های موجود: اعضا، متخصصان، رویداد/نتیجه، والیبال و فوتبال؛ پذیرش end-to-end هرکدام.
6. تعیین مدل canonical افتخارات و مسیر canonical درگاه عمومی.
7. آزمون انتشار عمومی، لغو انتشار، consent/guardian، inquiry rate-limit، رزرو هم‌زمان و Storage signed URL.

### P2 — تکمیل محصول
1. تیم و گروه تمرینی مشترک، انتساب تاریخچه‌دار سرمربی/کمک‌مربی/مسئول، برنامه تمرین و حضور و غیاب.
2. ثبت‌نام مسابقات عمومی، شرایط احراز و پرداخت مرتبط.
3. امور مالی، شهریه، فاکتور، پرداخت، رسید، تطبیق و برگشت.
4. بیمه و پرونده‌های حساس با دسترسی حداقلی.
5. اسناد، مکاتبات، جلسات، مصوبات، وظایف، اموال و تجهیزات.
6. اعلان‌ها و ارتباطات consent-aware.
7. گزارش‌های Excel/PDF، چاپ امن و داشبوردهای تحلیلی.
8. اشتراک SaaS، مدیریت پلن و control plane.
9. پایش، رخداد، retention، دسترس‌پذیری، RTL و UX موبایل.

## 11. حدود این ممیزی و اقدامات انجام‌نشده

این بررسی عمدتاً source-level و read-only بوده است. موارد زیر انجام نشدند:
- اجرای Migration یا SQL تغییردهنده روی دیتابیس زنده؛
- اجرای DDL/DML، تغییر ACL/Policy یا دست‌کاری Migration ledger؛
- ایجاد Supabase branch یا پروژه جدید؛
- ثبت/تغییر secret در Netlify؛
- Merge، deploy، force-push یا تغییر شاخه؛
- Restore واقعی Backup؛
- تست مرورگر با حساب‌های واقعی یا ساخت داده واقعی اعضا.

## 12. معیار خروج از وضعیت «نیمه‌کامل»

سامانه فقط وقتی آماده بهره‌برداری اعلام می‌شود که همه موارد زیر شواهد موفق داشته باشند:
1. Migration reconciliation کامل و بدون اختلاف حل‌نشده؛
2. PostgreSQL 17 isolated replay و SQL integration سبز؛
3. Restore واقعی و مستند؛
4. دو-tenant positive/negative authorization در API، DB، Storage، reports و search؛
5. secretها و runtime configuration تأییدشده؛
6. CI کامل شامل typecheck، lint، tests، dependency audit و production build؛
7. browser E2E برای پنل داخلی و وب‌سایت عمومی در موبایل و دسکتاپ؛
8. پذیرش نقش‌ها و workflowهای هر ماژول؛
9. تطبیق commit نهایی با Deploy؛
10. مجوز جداگانه برای Merge و Production release.

**حکم snapshot 2026-11-28: NOT PRODUCTION READY — ادامه توسعه و رفع موانع ضروری است.**
