# بررسی policy و grant جدول‌های حساس (فقط‌خواندنی)

تاریخ: 2026-12-14 | پروژه: `megbqtoihsuouiaxpifl`

## کشف اصلی: TRUNCATE برای نقش‌های عمومی و ورودی
**TRUNCATE به RLS وابسته نیست؛ اگر grant باشد، کل جدول بدون هیچ policyای پاک می‌شود.**

| جدول | نقش | مجوزها |
|---|---|---|
| `sports_competition_registrations` | **anon** | DELETE, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, SELECT |
| `sports_competition_registrations` | authenticated | DELETE, INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER, SELECT |
| `sports_honors` | authenticated | DELETE, INSERT, UPDATE, **TRUNCATE**, REFERENCES, TRIGGER, SELECT |
| `sports_specialist_profile_history` | authenticated | INSERT, **TRUNCATE**, REFERENCES, TRIGGER, SELECT |

- نقش **anon** روی `sports_competition_registrations` با وجود RLS و نبود policy برای anon، برای INSERT/UPDATE/DELETE مسدود است؛ اما **TRUNCATE مسدود نیست**.
- برای `sports_honors` و `sports_specialist_profile_history` نقش authenticated هم TRUNCATE دارد؛ یعنی هر کاربر ورودی، حتی عضو عادی، می‌تواند جدول را خالی کند.

## جداول سالم
- `sports_hall_of_fame`: RLS فعال، ۴ policy با شرط تأیید و رضایت و سن و tenant فعال. **grant به هیچ نقشی ندارد** (عملاً فقط از طریق توابع دسترسی دارد). اگر کد اپ مستقیم از جدول می‌خواند، باید با آن هماهنگ شود.
- `sports_member_private`: RLS و FORCE RLS، فقط owner/admin به آن SELECT دارند. **سالم.**
- `sports_member_accounts`: RLS و FORCE RLS، فقط خود کاربر یا admin. **سالم.**
- `sports_athlete_profiles`: فقط TRIGGER برای authenticated. **سالم.**
- `sports_tenant_modules`: INSERT/SELECT/UPDATE برای authenticated با ۳ policy. **قابل قبول، باید تابع نقش بررسی شود.**

## اقدام پیشنهادی (نیازمند تأیید مالک، افزایشی و بدون حذف داده)
```sql
revoke truncate on table public.sports_competition_registrations from anon, authenticated;
revoke insert, update, delete, references, trigger on table public.sports_competition_registrations from anon;
revoke truncate on table public.sports_honors from authenticated;
revoke truncate on table public.sports_specialist_profile_history from authenticated;
```

## چیزی که باید در اپ بررسی شود
- آیا کد اپ برای `sports_hall_of_fame` مستقیم از جدول می‌خواند یا از تابع RPC؟ (اگر مستقیم، grant لازم است و باید با تأیید اضافه شود).
- آیا نقش authenticated برای DELETE روی `sports_honors` در استفاده واقعی لازم است؟ (طبق PRD حذف فیزیکی مجاز نیست.)
