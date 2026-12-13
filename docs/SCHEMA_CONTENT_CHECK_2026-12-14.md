# بررسی محتوایی ۲۳ migration بدون فایل در مخزن (فقط‌خواندنی)

تاریخ: 2026-12-14 | پروژه: `megbqtoihsuouiaxpifl`

روش: برای هر migration ادعایی، وجود شیءهای شاخصی (جدول، ستون، تابع، policy) در schema زنده بررسی شد. چون فایل SQL این migrationها در مخزن نیست، محتوای دقیق آن‌ها با این روش ثابت نمی‌شود؛ فقط وجود/عدم وجود شیءهای شاخص سنجیده شد.

## نتایج

| نسخه | migration | شواهد زنده | وضعیت |
|---|---|---|---|
| 20261122121039 | specialist_information_banks | جدول، policy و تابع با این نام نیست | **ناهمانگ** |
| 20261122121217 | specialist_bank_privilege_hardening | وابسته به بانک بالا | **ناهمانگ** |
| 20261122121406 | backfill_existing_athlete_profiles | جدول sports_athlete_profiles موجود است | نیاز به بررسی داده |
| 20261122121506 | specialist_audit_after_write | تابع sports_specialist_profile_audit و جدول sports_specialist_profile_history موجود | موجود |
| 20261122170424 | sports_sensitive_fields_phase1_copy | ستون‌های حساس در sports_member_private (موجود) | موجود (بررسی محتوا لازم) |
| 20261124140607 | sports_member_self_service_foundation | جدول sports_member_accounts موجود | موجود |
| 20261124140728 | sports_member_self_service_force_rls | جداول موجود، RLS باید بررسی شود | نیاز به بررسی RLS |
| 20261124141100 | sports_member_account_server_only_writes | جدول موجود | نیاز به بررسی grant |
| 20261125092812 | sports_hall_of_fame | جدول sports_hall_of_fame موجود | موجود |
| 20261125092820 | sports_tenant_hierarchy | ستون‌های parent_tenant_id و organization_type در sports_tenants | موجود |
| 20261125092825 | sports_fk_covering_indexes | نیاز به بررسی ایندکس | نیاز به بررسی |
| 20261125092839 | sports_fk_remaining_indexes | نیاز به بررسی ایندکس | نیاز به بررسی |
| 20261125093315 | sports_honors_catalogue_column_access | ستون‌های افتخار (consent_status و غیره) موجود | نیاز به بررسی grant |
| 20261125094128 | sports_hall_of_fame_authenticated_access | جدول و نقش‌ها | نیاز به بررسی policy |
| 20261125094212 | sports_hall_of_fame_public_authenticated_read | نیاز به بررسی policy | نیاز به بررسی policy |
| 20261125094246 | sports_hall_of_fame_public_anon_only | نیاز به بررسی policy | نیاز به بررسی policy |
| 20261125094601 | sports_hall_of_fame_public_tenant_guard | نیاز به بررسی policy | نیاز به بررسی policy |
| 20261125094832 | sports_security_lint_hardening | نیاز به بررسی grant/RLS | نیاز به بررسی |
| 20261125095034 | sports_tenant_role_helper_grant_reconcile | نیاز به بررسی تابع نقش | نیاز به بررسی |
| 20261128051545 | sports_member_history_acl_and_private_member_table | جدول sports_member_private موجود | موجود |
| 20261202095331 | sports_tenant_module_controls | جدول sports_tenant_modules موجود | موجود |
| 20261202095335 | sports_competition_registration_workflow | جدول sports_competition_registrations و توابع مربوط موجود | موجود |
| 20261212191241 | sports_admin_support_modules | هیچ شیء شاخصی نیست | **ناهمانگ** |

## خلاصه
- **دو مورد ناهمانگ:** `specialist_information_banks` و `specialist_bank_privilege_hardening` (بانک تخصصی)، و `sports_admin_support_modules`. ledger آنها را اجراشده می‌داند، اما آثارشان در schema دیده نمی‌شود. این یعنی یا حذف شده‌اند، یا نام دیگری دارند، یا اصلاً اثر نداشته‌اند. بدون فایل منبع نمی‌توان علت را تشخیص داد.
- **بیشتر موارد با شواهد شیء زنده تایید شدند:** جداول و ستون‌های محوری (سلسله‌مراتب، تالار افتخار، ثبت‌نام مسابقه، حساب عضو، ماژول‌ها) در زنده هستند.
- **نامشخص برای RLS/grant/policy:** برای چند migration موردی وجود جدول تایید شده اما وضعیت سیاست‌ها و grantها هنوز بررسی نشده است.

## اقدام بعدی
1. بررسی read-only policy و grant برای جداول hall_of_fame و member_private و member_accounts.
2. بررسی چرایی نبود specialist_information_banks و sports_admin_support_modules: آیا چیزی به نام دیگری وجود دارد یا به آن‌ها نیازی نیست؛ با تأیید مالک.
3. برای مورد ین سند از تاریخچه GitHub (کمیت‌های قدیمی) فایل منبع بازیابی شود.
