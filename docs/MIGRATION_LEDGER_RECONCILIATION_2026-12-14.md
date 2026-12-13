# تطبیق ledger زنده با فایل‌های migration مخزن (اصلاح‌شده)

تاریخ: 2026-12-14 | پروژه: `megbqtoihsuouiaxpifl` | شاخه مرجع مخزن: `docs/prd-decisions-v1`

روش: مقایسهٔ **نامی** بین `list_migrations` زنده و فایل‌های `supabase/migrations/`. این گزارش محتوا را با schema زنده مقایسه نکرده است.

## خلاصه
- ledger زنده: **54** مورد
- منطبق نامی با فایل مخزن: **31** مورد
- در ledger، بدون فایل نامی در مخزن: **23** مورد
- در مخزن، بدون ledger نامی: **10** فایل

## الف) در ledger زنده، بدون فایل متناظر در مخزن (23)
نسخه | نام
---|---
20261122121039 | specialist_information_banks
20261122121217 | specialist_bank_privilege_hardening
20261122121406 | backfill_existing_athlete_profiles
20261122121506 | specialist_audit_after_write
20261122170424 | sports_sensitive_fields_phase1_copy
20261124140607 | sports_member_self_service_foundation
20261124140728 | sports_member_self_service_force_rls
20261124141100 | sports_member_account_server_only_writes
20261125092812 | sports_hall_of_fame
20261125092820 | sports_tenant_hierarchy
20261125092825 | sports_fk_covering_indexes
20261125092839 | sports_fk_remaining_indexes
20261125093315 | sports_honors_catalogue_column_access
20261125094128 | sports_hall_of_fame_authenticated_access
20261125094212 | sports_hall_of_fame_public_authenticated_read
20261125094246 | sports_hall_of_fame_public_anon_only
20261125094601 | sports_hall_of_fame_public_tenant_guard
20261125094832 | sports_security_lint_hardening
20261125095034 | sports_tenant_role_helper_grant_reconcile
20261128051545 | sports_member_history_acl_and_private_member_table
20261202095331 | sports_tenant_module_controls
20261202095335 | sports_competition_registration_workflow
20261212191241 | sports_admin_support_modules

## ب) منطبق نامی (31)
شامل: `metatya_initial_schema`، `revoke_rls_auto_enable_execute`، `create_leads_table`، `create_data_bank`، `create_orders_fallback`، `create_private_paid_packs_bucket`، `sports_multitenancy_core`، `sports_foreign_key_indexes`، `007_public_sports_rbac_hardening`، `008_public_sports_rbac_policy_cleanup`، `009_sports_member_history`، `009_sports_member_history_repair`، `sports_athlete_self_rls`، `public_sports_publication`، `public_announcements`، `public_sports_directory`، `public_sports_inquiries`، `sports_catalogue_foundation`، `sports_honors_gallery`، `sports_catalogue_nullable_references`، `sports_catalogue_public_submission_rpc`، `sports_honors_storage`، `sports_honors_active_tenant_publication`، `sports_inquiry_membership_review`، `sports_rbac_api_contract_alignment`، `sports_facility_booking_and_reporting`، `federation_directory_and_booking_audit`، `sports_public_facility_intake`، `sports_facility_hours_and_blocks`، `sports_tenant_module_rls_reconciliation`، `add_sports_content_revisions_and_update_fn`.

## ج) در مخزن، بدون ledger نامی (10)
- `20261119120000_sports_tenant_security_alignment.sql`
- `20261119150000_sports_member_history_hardening.sql`
- `20261119180000_010_volleyball_operational_module.sql` (حجم ~31KB)
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
- `20261123200000_sports_member_self_service.sql`
- `20261123203000_sports_member_account_admin_access.sql`
- `20261202150000_sports_record_lifecycle_audit.sql`
- `20261202160000_sports_personnel_directories.sql`
- `20261210170000_sports_tenant_module_registry.sql`
- `20261212120000_sports_event_result_publication_permissions.sql`

## د) وضعیت PR #23 (فقط‌خواندنی)
- وضعیت: Draft، باز، **mergeable_state = dirty (تضاد ادغام)**، آخرین به‌روزرسانی: 2026-11-24.
- شاخه پایه: `feat/athlete-services-dashboard-integration-v1` (نه `main`).
- توضیحات PR می‌گوید migrationهای فید عمومی و تالار افتخارات «روی Supabase زنده اعمال نشده‌اند». **این ادعا امروز نادرست است:** `sports_hall_of_fame`، `sports_tenant_hierarchy` و چند migration عمومی در ledger زنده ثبت شده‌اند.
- بنابراین توضیح PR باید با وضعیت واقعی به‌روز شود و با شاخه به `main` و حل تضاد ادغام بررسی شود.

## ه) اقدام بعدی
- گام ۱: برای مورد ج، بررسی read-only که جداول/توابع آن‌ها در schema زنده وجود دارند.
- گام ۲: برای مورد الف، پیدا کردن منبع فایل یا تهیهٔ migration افزایشی جایگزین.
- گام ۳: به‌روزرسانی و ادغام PR #23 با شاخه به `main` (با تأیید مالک).
- هیچ اجرای migration روی پروژهٔ زنده بدون تأیید مالک انجام نمی‌شود.

## وضعیت گیت‌ها
- گیت ۱ (PR): باز (PR #23 در تضاد ادغام و با شاخه پایه غیراستاندارد).
- گیت ۲ (migration): **باز.**
