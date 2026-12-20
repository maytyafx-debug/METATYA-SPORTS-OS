# دفتر تطبیق ۷۰ Migration با شاخه‌های Git

تاریخ بررسی: 2026-12-20  
پروژه Supabase: `megbqtoihsuouiaxpifl`  
مخزن: `maytyafx-debug/METATYA-SPORTS-OS`

## روش و کدها

مرجع ثبت: `supabase_migrations.schema_migrations`. تعداد رکوردها: **70**. مسیر بررسی‌شده در Git: `supabase/migrations/`.

- `E`: فایل با پیشوند نسخه ثبت‌شده در دفتر وجود دارد.
- `N`: فایل با نام Migration متناظر، ولی پیشوند نسخه متفاوت پیدا شده؛ صرفاً تطبیق نام است.
- `—`: فایل متناظر با نسخه یا نام در شاخه پیدا نشد.
- `=` و `≠`: Git blob فایل کاندید با فایل کاندید Integration یکسان یا متفاوت است.
- `?`: مقایسه blob ممکن نبود.

وجود فایل در شاخه اثبات اجرای آن در دیتابیس نیست. وجود رکورد در دفتر Supabase نیز به‌تنهایی ثابت نمی‌کند فایل فعلی Git دقیقاً همان منبع تاریخی است.

## خلاصه موجودی

| شاخص | Integration | main | شاخه تیراندازی |
|---|---:|---:|---:|
| فایل‌های موجود | 73 | 40 | 42 |
| تطبیق پیشوند نسخه (E) | 50 | 12 | 12 |
| تطبیق نام با پیشوند متفاوت (N) | 9 | 17 | 17 |
| بدون فایل متناظر | 11 | 41 | 41 |

Blob comparison در موارد قابل تطبیق: Integration↔main برابر 23 یکسان و 5 متفاوت؛ Integration↔شاخه تیراندازی برابر 23 یکسان و 5 متفاوت.

## تطبیق قطعی Migration شماره 20261219193339

دفتر Supabase: version `20261219193339`، name `complete_shared_team_results_foundation`، یک statement در ستون `statements`، `created_by=maytyafx@gmail.com`، بدون idempotency_key و بدون rollback.

فایل کاندید Integration:
`supabase/migrations/20261217170000_complete_shared_team_results_foundation.sql`  
Git blob SHA: `731a7639c68cddb3e6bc7aa320cf76bc76c6de4e`.

Statement ذخیره‌شده در Supabase مستقیماً با فایل مقایسه شد. پس از حذف کامنت‌های SQL و یکسان‌سازی whitespace، متن اجرایی دقیقاً برابر است. طول خام: ۲۱۲۹۸ در برابر ۲۱۸۲۵ نویسه. بنابراین محتوای اجرایی Migration بازیابی و تأیید شد؛ پیشوند فایل Git و version دفتر متفاوت‌اند، اما محتوای اجرایی یکسان است.

Migration قدیمی PR65 با نام `sports_shared_teams_assignments` و پیشوند `20261203140000` فایل دیگری است و با این Migration یکی نیست.

## یافته‌های مهم

- در ۵ مورد، فایل‌های کاندید با نام متناظر میان Integration و دو شاخه دیگر Git blob متفاوت دارند؛ برابری محتوایی آن‌ها فرض نمی‌شود.
- ۹ رکورد در هیچ‌یک از سه شاخه با نسخه یا نام متناظر پیدا نشدند:
- `20261128051545 sports_member_history_acl_and_private_member_table`
- `20261213213916 add_sports_content_revisions_and_update_fn`
- `20261213215822 revoke_truncate_and_anon_dml_on_sensitive_tables`
- `20261213215953 revoke_anon_select_competition_registrations`
- `20261213220211 set_sports_facility_weekly_hours_owner_admin_only`
- `20261215220653 sports_result_publication_lifecycle_unified`
- `20261215220712 reconcile_sports_members_manager_scoped_grants`
- `20261215220728 lock_down_result_lifecycle_trigger_function`
- `20261217124350 fix_specialist_create_member_column_grants`
- فایل‌های دارای تطبیق نام ولی پیشوند متفاوت، نیازمند بازیابی PR/Commit و مقایسه SQL هستند.
- برای ۶۹ Migration دیگر، تطبیق مستقیم متن statement ثبت‌شده در Supabase با فایل منبع انجام نشده است.

## دفتر ۷۰ رکورد

کدهای E/N/— فقط وضعیت فایل در شاخه را نشان می‌دهند؛ ستون SHA مقایسه Git blob است و جایگزین تطبیق SQL با دفتر Supabase نیست.

| Version | Supabase name | Integration | main | Shooting | main SHA vs I | Shooting SHA vs I |
|---|---|:---:|:---:|:---:|:---:|:---:|
| `20260930180707` | `metatya_initial_schema` | E | E | E | = | = |
| `20261003040647` | `revoke_rls_auto_enable_execute` | E | E | E | = | = |
| `20261004030939` | `create_leads_table` | E | E | E | = | = |
| `20261007033631` | `create_data_bank` | E | E | E | = | = |
| `20261027090025` | `create_orders_fallback` | E | E | E | = | = |
| `20261029043344` | `create_private_paid_packs_bucket` | E | E | E | = | = |
| `20261117090249` | `sports_multitenancy_core` | E | E | E | = | = |
| `20261117090346` | `sports_foreign_key_indexes` | E | E | E | = | = |
| `20261117120859` | `007_public_sports_rbac_hardening` | E | E | E | = | = |
| `20261117120934` | `008_public_sports_rbac_policy_cleanup` | E | E | E | = | = |
| `20261118232655` | `009_sports_member_history` | E | E | E | = | = |
| `20261119105357` | `009_sports_member_history_repair` | E | E | E | = | = |
| `20261122121039` | `specialist_information_banks` | E | — | — | ? | ? |
| `20261122121217` | `specialist_bank_privilege_hardening` | E | — | — | ? | ? |
| `20261122121406` | `backfill_existing_athlete_profiles` | E | — | — | ? | ? |
| `20261122121506` | `specialist_audit_after_write` | E | — | — | ? | ? |
| `20261122170424` | `sports_sensitive_fields_phase1_copy` | E | — | — | ? | ? |
| `20261124140607` | `sports_member_self_service_foundation` | E | — | — | ? | ? |
| `20261124140612` | `sports_athlete_self_rls` | E | N | N | ≠ | ≠ |
| `20261124140728` | `sports_member_self_service_force_rls` | E | — | — | ? | ? |
| `20261124141100` | `sports_member_account_server_only_writes` | E | — | — | ? | ? |
| `20261125092812` | `sports_hall_of_fame` | E | — | — | ? | ? |
| `20261125092820` | `sports_tenant_hierarchy` | E | — | — | ? | ? |
| `20261125092825` | `sports_fk_covering_indexes` | E | — | — | ? | ? |
| `20261125092839` | `sports_fk_remaining_indexes` | E | — | — | ? | ? |
| `20261125093003` | `public_sports_publication` | E | N | N | = | = |
| `20261125093012` | `public_announcements` | E | N | N | = | = |
| `20261125093020` | `public_sports_directory` | E | N | N | = | = |
| `20261125093106` | `public_sports_inquiries` | E | N | N | = | = |
| `20261125093114` | `sports_catalogue_foundation` | E | N | N | = | = |
| `20261125093134` | `sports_honors_gallery` | E | N | N | ≠ | ≠ |
| `20261125093142` | `sports_catalogue_nullable_references` | E | N | N | = | = |
| `20261125093149` | `sports_catalogue_public_submission_rpc` | E | — | — | ? | ? |
| `20261125093159` | `sports_honors_storage` | E | N | N | ≠ | ≠ |
| `20261125093205` | `sports_honors_active_tenant_publication` | E | N | N | = | = |
| `20261125093315` | `sports_honors_catalogue_column_access` | E | — | — | ? | ? |
| `20261125093551` | `sports_inquiry_membership_review` | E | N | N | = | = |
| `20261125093725` | `sports_rbac_api_contract_alignment` | E | N | N | = | = |
| `20261125093740` | `sports_facility_booking_and_reporting` | E | N | N | = | = |
| `20261125093753` | `federation_directory_and_booking_audit` | E | N | N | = | = |
| `20261125093837` | `sports_public_facility_intake` | E | N | N | ≠ | ≠ |
| `20261125093927` | `sports_facility_hours_and_blocks` | E | N | N | ≠ | ≠ |
| `20261125094128` | `sports_hall_of_fame_authenticated_access` | E | — | — | ? | ? |
| `20261125094212` | `sports_hall_of_fame_public_authenticated_read` | E | — | — | ? | ? |
| `20261125094246` | `sports_hall_of_fame_public_anon_only` | E | — | — | ? | ? |
| `20261125094601` | `sports_hall_of_fame_public_tenant_guard` | E | — | — | ? | ? |
| `20261125094832` | `sports_security_lint_hardening` | E | — | — | ? | ? |
| `20261125095034` | `sports_tenant_role_helper_grant_reconcile` | E | — | — | ? | ? |
| `20261128051545` | `sports_member_history_acl_and_private_member_table` | — | — | — | ? | ? |
| `20261202095331` | `sports_tenant_module_controls` | E | — | — | ? | ? |
| `20261202095335` | `sports_competition_registration_workflow` | E | — | — | ? | ? |
| `20261211183646` | `sports_tenant_module_rls_reconciliation` | — | N | — | ? | ? |
| `20261212191241` | `sports_admin_support_modules` | — | — | N | ? | ? |
| `20261213213916` | `add_sports_content_revisions_and_update_fn` | — | — | — | ? | ? |
| `20261213215822` | `revoke_truncate_and_anon_dml_on_sensitive_tables` | — | — | — | ? | ? |
| `20261213215953` | `revoke_anon_select_competition_registrations` | — | — | — | ? | ? |
| `20261213220211` | `set_sports_facility_weekly_hours_owner_admin_only` | — | — | — | ? | ? |
| `20261215145028` | `sports_public_announcements_manager_write_policies` | N | — | — | ? | ? |
| `20261215145030` | `sports_members_manager_scoped_api_grants` | N | — | — | ? | ? |
| `20261215220653` | `sports_result_publication_lifecycle_unified` | — | — | — | ? | ? |
| `20261215220703` | `unify_sports_honors_hall_of_fame` | N | — | — | ? | ? |
| `20261215220712` | `reconcile_sports_members_manager_scoped_grants` | — | — | — | ? | ? |
| `20261215220728` | `lock_down_result_lifecycle_trigger_function` | — | — | — | ? | ? |
| `20261216211426` | `sports_organization_management` | N | — | — | ? | ? |
| `20261217124350` | `fix_specialist_create_member_column_grants` | — | — | — | ? | ? |
| `20261219193339` | `complete_shared_team_results_foundation` | N | — | — | ? | ? |
| `20261220095836` | `20261219130000_unified_people_honors_identity_workflow` | N | — | — | ? | ? |
| `20261220095839` | `20261219143000_auto_membership_numbers` | N | — | — | ? | ? |
| `20261220095842` | `20261219160000_member_identity_documents_workflow` | N | — | — | ? | ? |
| `20261220095844` | `20261219170000_athlete_honor_submissions_and_record_requests` | N | — | — | ? | ? |

## فایل‌های موجود خارج از تطبیق نسخه/نام با دفتر

### integration/sports-os-unified-v1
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

### main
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

### feat/ilam-shooting-reference-portal-v1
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

## اقدام بعدی

1. بازیابی PR/Commit برای ۹ رکورد فاقد منبع در سه شاخه.
2. بررسی Diff محتوایی پنج مورد دارای Git blob متفاوت.
3. بازیابی و تطبیق فایل‌های دارای پیشوند متفاوت با متن statement ثبت‌شده در Supabase.
4. بررسی ۶۹ رکورد باقی‌مانده برای تطبیق متن SQL؛ هیچ پیشوند یا تاریخچه‌ای بازنویسی نشود.
5. بررسی فایل‌های اضافی شاخه‌ها پیش از هر تصمیم ادغام یا حذف.

**هیچ Migration، داده، سیاست RLS، شاخه اصلی، PR یا Deploy در این ممیزی تغییر نکرده است.** این commit صرفاً مستندات ممیزی را در شاخه governance به‌روزرسانی می‌کند.


## الحاقیه اجرایی — پیگیری منشأ ۹ Migration و تطبیق با statement زنده (۲۰۲۶-۱۲-۲۰)

### دامنه و روش
- دفتر زنده `supabase_migrations.schema_migrations` فقط‌خواندنی خوانده شد؛ برای هر ۹ نسخه، `version`، `name` و `statements` استخراج شد.
- برای ۸ نسخه فاقد منبع، جست‌وجوی Commit بر اساس نام کامل، جست‌وجوی PR بر اساس نام کامل، تاریخچه GitHub برای مسیر دقیق فایل و فهرست فایل‌های Migration در PRهای مرتبط بررسی شد.
- مسیرهای دقیق بررسی‌شده برای هشت مورد:
  - `20261213213916_add_sports_content_revisions_and_update_fn.sql`
  - `20261213215822_revoke_truncate_and_anon_dml_on_sensitive_tables.sql`
  - `20261213215953_revoke_anon_select_competition_registrations.sql`
  - `20261213220211_set_sports_facility_weekly_hours_owner_admin_only.sql`
  - `20261215220653_sports_result_publication_lifecycle_unified.sql`
  - `20261215220712_reconcile_sports_members_manager_scoped_grants.sql`
  - `20261215220728_lock_down_result_lifecycle_trigger_function.sql`
  - `20261217124350_fix_specialist_create_member_column_grants.sql`
- نتیجه جست‌وجوی مسیر دقیق Commit برای هر هشت مورد: تاریخچه‌ای برنگشت. جست‌وجوی نام کامل در Commit و PR نیز نتیجه‌ای نداد. این نتیجه فقط درباره مسیر/نام دقیق است و وجود SQL معادل با نام دیگر را رد نمی‌کند.

### اصلاح یک ارجاع تاریخی
- ادعای قبلی مبنی بر اینکه PR #34 فایل دقیق `20261128051545_sports_member_history_acl_and_private_member_table.sql` را تغییر داده، با فهرست واقعی فایل‌های PR #34 تأیید نشد.
- فهرست واقعی PR #34 شامل پنج فایل Migration دیگر با پیشوندهای `2026112212...` و `2026112217...` است؛ فایل مورد ادعا در آن فهرست نیست.
- بنابراین منشأ نسخه `20261128051545` همچنان **تأییدنشده** است. PR #34 در این مرحله مدرک منشأ آن محسوب نمی‌شود.
- نتیجه فعلی: منشأ مستقیم هر ۹ نسخه هنوز با مسیر/Commit/PR قابل استناد اثبات نشده است. اطمینان: **بالا درباره عدم تطبیق نام/مسیر دقیق در جست‌وجوهای انجام‌شده؛ پایین درباره نبود هرگونه منبع تاریخی یا SQL معادل در شاخه‌های قدیمی بررسی‌نشده**.

### تطبیق پنج اختلاف محتوایی با statement دفتر Supabase
روش مقایسه: حذف کامنت‌های SQL و نرمال‌سازی فاصله‌ها و حروف؛ این آزمون تطبیق متنی نرمال‌شده است، نه اثبات هم‌ارزی معنایی یا برابری بایت خام.

| نسخه دفتر | فایل Integration | نتیجه با statement زنده |
|---|---|---|
| `20261124140612` | `20261124140612_sports_athlete_self_rls.sql` | عدم تطبیق متنی نرمال‌شده |
| `20261125093134` | `20261125093134_sports_honors_gallery.sql` | عدم تطبیق متنی نرمال‌شده |
| `20261125093159` | `20261125093159_sports_honors_storage.sql` | عدم تطبیق متنی نرمال‌شده |
| `20261125093837` | `20261125093837_sports_public_facility_intake.sql` | عدم تطبیق متنی نرمال‌شده |
| `20261125093927` | `20261125093927_sports_facility_hours_and_blocks.sql` | تطبیق متنی نرمال‌شده دقیق |

- نسخه‌های متناظر در `main` نیز با statementهای زنده در آزمون متنی نرمال‌شده تطبیق نکردند.
- در نتیجه، برای چهار مورد اول هنوز نمی‌توان یکی از دو نسخه Integration یا main را به‌عنوان منبع SQL اعمال‌شده معرفی کرد.
- برای `20261125093927`، فایل Integration با statement زنده تطبیق متنی نرمال‌شده دقیق دارد؛ فایل main تطبیق ندارد. اطمینان: **بالا برای تطبیق متن نرمال‌شده Integration؛ نه ادعای برابری خام بایت‌ها**.

### وضعیت فایل‌های هم‌موضوع با نام/پیشوند دیگر
- PR #87 شامل Migration با نام `20261212120000_sports_event_result_publication_permissions.sql` است؛ این مسیر به‌تنهایی منشأ `20261215220653` را اثبات نمی‌کند.
- PR #95 شامل `20261215100000_sports_result_publication_lifecycle.sql` است؛ این فایل در دفتر زنده با نسخه/نام مورد هدف تطبیق داده نشد و جایگزین منبع محسوب نمی‌شود.
- PR #97 و #102 شامل `20261215130000_sports_members_manager_scoped_api_grants.sql` هستند؛ این نیز اثبات منشأ `20261215220712` نیست.
- فایل‌های فوق صرفاً سرنخ‌های هم‌موضوع‌اند؛ تا زمان مقایسه کامل متن SQL با statement مربوط، سطح اطمینان منشأ **پایین/تأییدنشده** باقی می‌ماند.

### نتیجه مرحله و کار باقیمانده
- استخراج statement زنده برای هر ۹ نسخه: **انجام شد**.
- تعیین منشأ قطعی هر ۹ نسخه: **انجام‌نشده**.
- تطبیق متنی نرمال‌شده پنج اختلاف: **۱ مورد منطبق، ۴ مورد نامنطبق/حل‌نشده**.
- تعیین تکلیف معنایی چهار اختلاف باقیمانده: **انجام‌نشده**؛ نیازمند diff دقیق SQL و بررسی اثر مجوزها/RLS/توابع، نه انتخاب خودکار یکی از شاخه‌ها.
- این الحاقیه یک ثبت موقت شواهد است و معیار پایان درخواستی را محقق‌شده اعلام نمی‌کند.

**محدودیت عملیات رعایت شد:** هیچ Migration، SQL تغییردهنده، داده، سیاست، تاریخچه Git، شاخه محصول، PR، Merge یا Deploy تغییر نکرد. فقط همین سند ممیزی در شاخه governance به‌صورت الحاقیه مستنداتی به‌روزرسانی شد.
