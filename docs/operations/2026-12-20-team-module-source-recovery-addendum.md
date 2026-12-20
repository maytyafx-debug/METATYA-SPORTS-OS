# الحاقیه اصلاحی — بازیابی منبع ماژول تیم‌ها و تفکیک آن از Migration نتایج تیمی

**تاریخ:** 2026-12-20  
**مبنای بررسی:** PR #65، Supabase live catalog و migration ledger  
**نوع:** فقط‌خواندنی

## اصلاح برداشت قبلی

در گزارش قبلی، مسیر فرضی `20261219193339_complete_shared_team_results_foundation.sql` به‌عنوان فایل مفقود پیگیری شد. بررسی تاریخی PRها نشان داد که باید دو موضوع مستقل از هم تفکیک شوند:

1. **ماژول تیم‌ها و انتصاب مسئولیت‌ها** در PR #65 پیاده‌سازی شده است.
2. **Migration ثبت‌شده در ledger با نام `complete_shared_team_results_foundation` و version `20261219193339`** موضوع دیگری است و منبع فایل آن هنوز بازیابی نشده است.

PR #65:
- عنوان: `feat: add shared cross-sport teams and assignment history`
- URL: https://github.com/maytyafx-debug/METATYA-SPORTS-OS/pull/65
- وضعیت: merged
- Base: `integration/sports-os-unified-v1`
- Merge commit: `0ef6589171260b69e09843461d2a6d0c6b047a27`
- فایل Migration: `supabase/migrations/20261203140000_sports_shared_teams_assignments.sql`
- SHA فایل در Integration: `e27ce8fa934050c39ae7916dde69e4cf652b92b7`

این فایل در Integration و branch اصلی PR وجود دارد؛ در `main` و شاخه انتشار `feat/ilam-shooting-reference-portal-v1` با همان مسیر وجود نداشت.

اجرای CI و Migration replay مربوط به merge PR #65 موفق بوده است:
- Migration replay: run `47057203795` — SUCCESS
- CI: run `47057203818` — SUCCESS

این نتایج مربوط به PR #65 و commit خودش است؛ آن‌ها اثبات اجرای این Migration روی Supabase زنده یا ارتباط با Deploy فعلی `ilm-shooting` نیستند.

## وضعیت مشاهده‌شده در Supabase زنده

جدول‌های زیر وجود دارند و RLS و FORCE RLS روی آن‌ها فعال است:
- `sports_teams`
- `sports_team_assignments`
- `sports_team_assignment_audit`
- `sports_team_members`

تعداد رکوردهای فعلی هر چهار جدول: صفر.

Policyهای فعلی:
- `sports_teams`: مدیر/مالک برای SELECT و INSERT.
- `sports_team_assignments`: مدیر/مالک برای SELECT، INSERT و UPDATE.
- `sports_team_assignment_audit`: مدیر/مالک برای SELECT.
- `sports_team_members`: مدیر/مالک برای SELECT، INSERT و UPDATE.

Foreign keyهای مرکب `(team_id, tenant_id)` و `(member_id, tenant_id)` در `sports_team_assignments` مرز Tenant را در رابطه‌های اصلی enforce می‌کنند. قیدهای تاریخ و role نیز در schema زنده مشاهده شدند.

**مغایرت با ledger:** نسخه `20261203140000` با نام `sports_shared_teams_assignments` در فهرست 70 Migration ثبت‌شده‌ای که از Supabase خوانده شد، دیده نشد. بنابراین وجود schema و فایل منبع تأیید شده، اما تطبیق آن با ledger و منشأ دقیق اعمال آن روی دیتابیس زنده هنوز تأییدنشده است. نباید Migration را دوباره اجرا کرد یا صرفاً برای رفع اختلاف ledger نسخه جدیدی ساخت.

## تفکیک از Migration نتایج تیمی

Ledger همچنان این مورد جداگانه را ثبت می‌کند:
- version: `20261219193339`
- name: `complete_shared_team_results_foundation`

PR #65 Migration بالا، جداول `sports_teams`، `sports_team_assignments` و `sports_team_assignment_audit` را ایجاد می‌کند؛ آن را نباید به‌عنوان منبع اثبات‌شده Migration `complete_shared_team_results_foundation` معرفی کرد.

برای بستن این اختلاف باید commit/PR یا منبع دقیق SQL مربوط به version `20261219193339` بازیابی و با ساختار واقعی جداول/نتایج تیمی مقایسه شود. تا آن زمان Migration تازه‌ای ساخته یا اجرا نمی‌شود.

## نتیجه و مرز

- منبع کد ماژول تیم‌ها بازیابی شد.
- وضعیت RLS، policyها، constraints و شمار رکوردهای جدول‌های آن فقط خوانده شد.
- هیچ داده، schema، ledger، policy یا grant تغییر نکرد.
- هیچ merge، PR، deploy یا Agent Runner اجرا نشد.

**وضعیت:** منبع PR #65 بازیابی‌شده؛ هم‌ترازی ledger این Migration تأییدنشده؛ منبع Migration `20261219193339` همچنان باز است.
