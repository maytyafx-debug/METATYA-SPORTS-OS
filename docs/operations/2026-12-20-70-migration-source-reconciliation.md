# دفتر تطبیق ۷۰ Migration با شاخه‌های Git

تاریخ بررسی: 2026-12-20  
پروژه Supabase: `megbqtoihsuouiaxpifl`  
مخزن: `maytyafx-debug/METATYA-SPORTS-OS`

## دامنه و روش

- مرجع ثبت‌شده: خروجی `supabase_migrations.schema_migrations` از Supabase.
- تعداد رکوردهای ثبت‌شده: **70**.
- شاخه‌های بررسی‌شده: `integration/sports-os-unified-v1`، `main` و `feat/ilam-shooting-reference-portal-v1`.
- فقط فایل‌های مسیر `supabase/migrations/` بررسی شدند.
- کد `E`: فایل با پیشوند نسخه ثبت‌شده در دفتر وجود دارد.
- کد `N`: فایل با نام Migration متناظر پیدا شده، اما پیشوند نسخه فایل متفاوت است؛ این فقط تطبیق نام است، نه اثبات برابری محتوا.
- کد `—`: فایل متناظر با نسخه/نام در آن شاخه پیدا نشد.
- ستون‌های SHA، برابری یا تفاوت Git blob فایل کاندید در شاخه با فایل کاندید Integration را نشان می‌دهند؛ `?` یعنی مقایسه ممکن نبود.
- وجود فایل در شاخه، به‌تنهایی اثبات اجرای آن در دیتابیس نیست. ثبت در دفتر Supabase نیز به‌تنهایی اثبات نمی‌کند فایل فعلی Git دقیقاً همان متن اصلی است.

## خلاصه

| شاخص | Integration | main | شاخه تیراندازی |
|---|---:|---:|---:|
| تعداد فایل‌های Migration | 73 | 40 | 42 |
| تطبیق پیشوند نسخه (E) | 0 | 0 | 0 |
| تطبیق نام با پیشوند متفاوت (N) | 0 | 0 | 0 |
| بدون فایل متناظر در شاخه | 70 | 70 | 70 |

تطبیق blob میان فایل‌های کاندید Integration و main: **0 یکسان، 0 متفاوت**.  
تطبیق blob میان فایل‌های کاندید Integration و شاخه تیراندازی: **0 یکسان، 0 متفاوت**.

## نتیجه مهم: Migration شماره 20261219193339

دفتر Supabase ثبت کرده است:

- Version: `20261219193339`
- Name: `complete_shared_team_results_foundation`
- یک statement ذخیره‌شده در ستون `statements`
- `created_by` برابر `maytyafx@gmail.com`
- `idempotency_key` تهی و rollback ثبت نشده است.

فایل کاندید در Integration:
`supabase/migrations/20261217170000_complete_shared_team_results_foundation.sql`

Git blob SHA: `731a7639c68cddb3e6bc7aa320cf76bc76c6de4e`.

متن statement ذخیره‌شده در Supabase با محتوای فایل مقایسه شد. پس از حذف کامنت‌های SQL و یکسان‌سازی فاصله‌ها، متن اجرایی دقیقاً برابر است؛ طول متن خام به دلیل کامنت‌ها/فاصله‌ها متفاوت است (۲۱۲۹۸ در برابر ۲۱۸۲۵ نویسه). بنابراین **تطبیق محتوای اجرایی این Migration تأیید شده است**، با این تفاوت که پیشوند فایل Git و نسخه ثبت‌شده در دفتر یکی نیستند. این تطبیق، منشأ محتوای SQL را مشخص می‌کند؛ تاریخچه ثبت نسخه تغییر داده نشده است.

همچنین Migration قدیمی PR65 با نام `sports_shared_teams_assignments` و پیشوند `20261203140000` فایل جداگانه‌ای است و نباید با Migration شماره `20261219193339` یکی فرض شود.

## یافته‌های اختلاف شاخه‌ها

1. Integration دارای ۷۳ فایل است؛ ۵۰ مورد با پیشوند نسخه دفتر و ۹ مورد با تطبیق نام ولی پیشوند متفاوت پیدا شدند. ۱۱ رکورد دفتر در این شاخه فایل متناظر ندارند.
2. main دارای ۴۰ فایل است؛ ۱۲ مورد با پیشوند نسخه و ۱۷ مورد با تطبیق نام پیدا شدند. ۴۱ رکورد دفتر در این شاخه فایل متناظر ندارند.
3. شاخه تیراندازی دارای ۴۲ فایل است؛ ۱۲ مورد با پیشوند نسخه و ۱۷ مورد با تطبیق نام پیدا شدند. ۴۱ رکورد دفتر در این شاخه فایل متناظر ندارند.
4. در پنج مورد از فایل‌هایی که بر اساس نام میان Integration و دو شاخه دیگر متناظر تشخیص داده شدند، Git blob متفاوت است؛ بنابراین این موارد صرفاً به دلیل نام مشترک، معادل محسوب نمی‌شوند.
5. ۹ Migration ثبت‌شده در دفتر در هیچ‌یک از سه شاخه فعلی با تطبیق نسخه یا نام پیدا نشدند:
   - `20261128051545 sports_member_history_acl_and_private_member_table`
   - `20261213213916 add_sports_content_revisions_and_update_fn`
   - `20261213215822 revoke_truncate_and_anon_dml_on_sensitive_tables`
   - `20261213215953 revoke_anon_select_competition_registrations`
   - `20261213220211 set_sports_facility_weekly_hours_owner_admin_only`
   - `20261215220653 sports_result_publication_lifecycle_unified`
   - `20261215220712 reconcile_sports_members_manager_scoped_grants`
   - `20261215220728 lock_down_result_lifecycle_trigger_function`
   - `20261217124350 fix_specialist_create_member_column_grants`

## دفتر ۷۰ رکورد

| نسخه ثبت‌شده | نام ثبت‌شده در Supabase | Integration | main | شاخه تیراندازی | SHA در main نسبت به Integration | SHA در تیراندازی نسبت به Integration |
|---|---|:---:|:---:|:---:|:---:|:---:|
| `20260930180707` | `metatya_initial_schema` | — | — | — | ? | ? |
| `20261003040647` | `revoke_rls_auto_enable_execute` | — | — | — | ? | ? |
| `20261004030939` | `create_leads_table` | — | — | — | ? | ? |
| `20261007033631` | `create_data_bank` | — | — | — | ? | ? |
| `20261027090025` | `create_orders_fallback` | — | — | — | ? | ? |
| `20261029043344` | `create_private_paid_packs_bucket` | — | — | — | ? | ? |
| `20261117090249` | `sports_multitenancy_core` | — | — | — | ? | ? |
| `20261117090346` | `sports_foreign_key_indexes` | — | — | — | ? | ? |
| `20261117120859` | `007_public_sports_rbac_hardening` | — | — | — | ? | ? |
| `20261117120934` | `008_public_sports_rbac_policy_cleanup` | — | — | — | ? | ? |
| `20261118232655` | `009_sports_member_history` | — | — | — | ? | ? |
| `20261119105357` | `009_sports_member_history_repair` | — | — | — | ? | ? |
| `20261122121039` | `specialist_information_banks` | — | — | — | ? | ? |
| `20261122121217` | `specialist_bank_privilege_hardening` | — | — | — | ? | ? |
| `20261122121406` | `backfill_existing_athlete_profiles` | — | — | — | ? | ? |
| `20261122121506` | `specialist_audit_after_write` | — | — | — | ? | ? |
| `20261122170424` | `sports_sensitive_fields_phase1_copy` | — | — | — | ? | ? |
| `20261124140607` | `sports_member_self_service_foundation` | — | — | — | ? | ? |
| `20261124140612` | `sports_athlete_self_rls` | — | — | — | ? | ? |
| `20261124140728` | `sports_member_self_service_force_rls` | — | — | — | ? | ? |
| `20261124141100` | `sports_member_account_server_only_writes` | — | — | — | ? | ? |
| `20261125092812` | `sports_hall_of_fame` | — | — | — | ? | ? |
| `20261125092820` | `sports_tenant_hierarchy` | — | — | — | ? | ? |
| `20261125092825` | `sports_fk_covering_indexes` | — | — | — | ? | ? |
| `20261125092839` | `sports_fk_remaining_indexes` | — | — | — | ? | ? |
| `20261125093003` | `public_sports_publication` | — | — | — | ? | ? |
| `20261125093012` | `public_announcements` | — | — | — | ? | ? |
| `20261125093020` | `public_sports_directory` | — | — | — | ? | ? |
| `20261125093106` | `public_sports_inquiries` | — | — | — | ? | ? |
| `20261125093114` | `sports_catalogue_foundation` | — | — | — | ? | ? |
| `20261125093134` | `sports_honors_gallery` | — | — | — | ? | ? |
| `20261125093142` | `sports_catalogue_nullable_references` | — | — | — | ? | ? |
| `20261125093149` | `sports_catalogue_public_submission_rpc` | — | — | — | ? | ? |
| `20261125093159` | `sports_honors_storage` | — | — | — | ? | ? |
| `20261125093205` | `sports_honors_active_tenant_publication` | — | — | — | ? | ? |
| `20261125093315` | `sports_honors_catalogue_column_access` | — | — | — | ? | ? |
| `20261125093551` | `sports_inquiry_membership_review` | — | — | — | ? | ? |
| `20261125093725` | `sports_rbac_api_contract_alignment` | — | — | — | ? | ? |
| `20261125093740` | `sports_facility_booking_and_reporting` | — | — | — | ? | ? |
| `20261125093753` | `federation_directory_and_booking_audit` | — | — | — | ? | ? |
| `20261125093837` | `sports_public_facility_intake` | — | — | — | ? | ? |
| `20261125093927` | `sports_facility_hours_and_blocks` | — | — | — | ? | ? |
| `20261125094128` | `sports_hall_of_fame_authenticated_access` | — | — | — | ? | ? |
| `20261125094212` | `sports_hall_of_fame_public_authenticated_read` | — | — | — | ? | ? |
| `20261125094246` | `sports_hall_of_fame_public_anon_only` | — | — | — | ? | ? |
| `20261125094601` | `sports_hall_of_fame_public_tenant_guard` | — | — | — | ? | ? |
| `20261125094832` | `sports_security_lint_hardening` | — | — | — | ? | ? |
| `20261125095034` | `sports_tenant_role_helper_grant_reconcile` | — | — | — | ? | ? |
| `20261128051545` | `sports_member_history_acl_and_private_member_table` | — | — | — | ? | ? |
| `20261202095331` | `sports_tenant_module_controls` | — | — | — | ? | ? |
| `20261202095335` | `sports_competition_registration_workflow` | — | — | — | ? | ? |
| `20261211183646` | `sports_tenant_module_rls_reconciliation` | — | — | — | ? | ? |
| `20261212191241` | `sports_admin_support_modules` | — | — | — | ? | ? |
| `20261213213916` | `add_sports_content_revisions_and_update_fn` | — | — | — | ? | ? |
| `20261213215822` | `revoke_truncate_and_anon_dml_on_sensitive_tables` | — | — | — | ? | ? |
| `20261213215953` | `revoke_anon_select_competition_registrations` | — | — | — | ? | ? |
| `20261213220211` | `set_sports_facility_weekly_hours_owner_admin_only` | — | — | — | ? | ? |
| `20261215145028` | `sports_public_announcements_manager_write_policies` | — | — | — | ? | ? |
| `20261215145030` | `sports_members_manager_scoped_api_grants` | — | — | — | ? | ? |
| `20261215220653` | `sports_result_publication_lifecycle_unified` | — | — | — | ? | ? |
| `20261215220703` | `unify_sports_honors_hall_of_fame` | — | — | — | ? | ? |
| `20261215220712` | `reconcile_sports_members_manager_scoped_grants` | — | — | — | ? | ? |
| `20261215220728` | `lock_down_result_lifecycle_trigger_function` | — | — | — | ? | ? |
| `20261216211426` | `sports_organization_management` | — | — | — | ? | ? |
| `20261217124350` | `fix_specialist_create_member_column_grants` | — | — | — | ? | ? |
| `20261219193339` | `complete_shared_team_results_foundation` | — | — | — | ? | ? |
| `20261220095836` | `20261219130000_unified_people_honors_identity_workflow` | — | — | — | ? | ? |
| `20261220095839` | `20261219143000_auto_membership_numbers` | — | — | — | ? | ? |
| `20261220095842` | `20261219160000_member_identity_documents_workflow` | — | — | — | ? | ? |
| `20261220095844` | `20261219170000_athlete_honor_submissions_and_record_requests` | — | — | — | ? | ? |

## فایل‌های موجود ولی خارج از تطبیق نام/نسخه با دفتر

### فایل‌های خارج از تطبیق دفتر در integration/sports-os-unified-v1
- `20261119120000_sports_tenant_security_alignment.sql`
- `20261119150000_sports_member_history_hardening.sql`
- `20261119180000_010_volleyball_operational_module.sql`
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
- `20261203120000_membership_renewal_review.sql`
- `20261203130000_sports_training_attendance.sql`
- `20261203140000_sports_shared_teams_assignments.sql`
- `20261203150000_sports_coach_staff_scoped_read_access.sql`
- `20261207100000_sports_coach_workspace_scoped_operations.sql`
- `20261207100000_sports_hall_of_fame_storage_public_read.sql`
- `20261214190000_sports_tenant_module_audit_policy_reconciliation.sql`
- `20261215100000_sports_result_publication_lifecycle.sql`
- `20261217160000_sports_board_membership_terms.sql`
- `20261217180000_sports_results_review_and_retention.sql`

### فایل‌های خارج از تطبیق دفتر در main
- `20261119120000_sports_tenant_security_alignment.sql`
- `20261119150000_sports_member_history_hardening.sql`
- `20261119180000_010_volleyball_operational_module.sql`
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
- `20261123200000_sports_member_self_service.sql`
- `20261123203000_sports_member_account_admin_access.sql`
- `20261124060000_sports_catalogue_public_and_submission_rpc.sql`
- `20261202150000_sports_record_lifecycle_audit.sql`
- `20261202160000_sports_personnel_directories.sql`
- `20261210170000_sports_tenant_module_registry.sql`
- `20261212120000_sports_event_result_publication_permissions.sql`

### فایل‌های خارج از تطبیق دفتر در feat/ilam-shooting-reference-portal-v1
- `20261119120000_sports_tenant_security_alignment.sql`
- `20261119150000_sports_member_history_hardening.sql`
- `20261119180000_010_volleyball_operational_module.sql`
- `20261119200000_016_member_history_audit_and_private_grant_revoke.sql`
- `20261123200000_sports_member_self_service.sql`
- `20261123203000_sports_member_account_admin_access.sql`
- `20261124060000_sports_catalogue_public_and_submission_rpc.sql`
- `20261202150000_sports_record_lifecycle_audit.sql`
- `20261202160000_sports_personnel_directories.sql`
- `20261202170000_finance_ledger_baseline_checks.sql`
- `20261202171000_sports_facility_booking_least_privilege.sql`
- `20261202172000_sports_announcements_publish_rpc.sql`
- `20261202173000_sports_dues_management.sql`

## محدودیت و اقدام بعدی

- این دفتر، موجودی و تطبیق فایل‌ها و شناسه‌ها را ثبت می‌کند؛ **برابری محتوای SQL با دفتر برای ۶۹ Migration دیگر هنوز بررسی نشده است**.
- موارد `N` نیازمند بازیابی PR/Commit و مقایسه SQL هستند؛ تغییر پیشوند فایل یا بازنویسی تاریخچه توصیه نمی‌شود.
- ۹ مورد فاقد منبع در سه شاخه باید از تاریخچه PR/Commit و artifactهای CI بازیابی شوند؛ فایل جایگزین ساخته نشود.
- پنج مورد با Git blob متفاوت باید Diff محتوایی جداگانه بگیرند.
- فایل‌های اضافی هر شاخه نیز باید از نظر تاریخچه، اجرا و نیاز عملیاتی بررسی شوند؛ حذف یا انتقال انجام نشود.
- هیچ Migration، داده، سیاست RLS، شاخه، PR یا Deploy در این بررسی تغییر نکرده است.
