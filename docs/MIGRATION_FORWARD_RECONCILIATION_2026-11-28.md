# Sports OS — Forward-only migration reconciliation plan

**Snapshot:** 2026-11-28  
**Target repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Target branch:** `security/parallel-hardening-prep-20261126`  
**Reviewed code commit:** `f8badd6e7d0a31fb92fc3bd7a23a8e291ed1fe10`  
**Supabase project:** `megbqtoihsuouiaxpifl` (PostgreSQL 17.11)  
**Mode:** read-only live inspection + source analysis. No SQL writes or migration execution.

## 1. Decision

**Do not run the 11 unrecorded repository migrations as a batch. Do not insert or update migration-ledger rows manually. The historical source for live version 20261128051545 has been recovered exactly; preserve it unchanged.**

The live database has 49 recorded versions. The audited branch now contains 60 timestamped SQL files. Eleven repository versions are absent from the live ledger. The one live version whose source was previously missing (20261128051545) has now been recovered verbatim from PostgreSQL logs and restored to the repository. Some missing repository migrations are proposals, not historical migrations; some are security hardening; one introduces the volleyball operational schema.

The correct route is a reviewed, forward-only reconciliation with a disposable PostgreSQL 17 replay, schema/catalog comparison, and explicit approval before any live DDL.

## 2. Exact live migration ledger (49)

| # | Version | Name |
|---:|---|---|
| 1 | 20260930180707 | metatya_initial_schema |
| 2 | 20261003040647 | revoke_rls_auto_enable_execute |
| 3 | 20261004030939 | create_leads_table |
| 4 | 20261007033631 | create_data_bank |
| 5 | 20261027090025 | create_orders_fallback |
| 6 | 20261029043344 | create_private_paid_packs_bucket |
| 7 | 20261117090249 | sports_multitenancy_core |
| 8 | 20261117090346 | sports_foreign_key_indexes |
| 9 | 20261117120859 | 007_public_sports_rbac_hardening |
| 10 | 20261117120934 | 008_public_sports_rbac_policy_cleanup |
| 11 | 20261118232655 | 009_sports_member_history |
| 12 | 20261119105357 | 009_sports_member_history_repair |
| 13 | 20261122121039 | specialist_information_banks |
| 14 | 20261122121217 | specialist_bank_privilege_hardening |
| 15 | 20261122121406 | backfill_existing_athlete_profiles |
| 16 | 20261122121506 | specialist_audit_after_write |
| 17 | 20261122170424 | sports_sensitive_fields_phase1_copy |
| 18 | 20261124140607 | sports_member_self_service_foundation |
| 19 | 20261124140612 | sports_athlete_self_rls |
| 20 | 20261124140728 | sports_member_self_service_force_rls |
| 21 | 20261124141100 | sports_member_account_server_only_writes |
| 22 | 20261125092812 | sports_hall_of_fame |
| 23 | 20261125092820 | sports_tenant_hierarchy |
| 24 | 20261125092825 | sports_fk_covering_indexes |
| 25 | 20261125092839 | sports_fk_remaining_indexes |
| 26 | 20261125093003 | public_sports_publication |
| 27 | 20261125093012 | public_announcements |
| 28 | 20261125093020 | public_sports_directory |
| 29 | 20261125093106 | public_sports_inquiries |
| 30 | 20261125093114 | sports_catalogue_foundation |
| 31 | 20261125093134 | sports_honors_gallery |
| 32 | 20261125093142 | sports_catalogue_nullable_references |
| 33 | 20261125093149 | sports_catalogue_public_submission_rpc |
| 34 | 20261125093159 | sports_honors_storage |
| 35 | 20261125093205 | sports_honors_active_tenant_publication |
| 36 | 20261125093315 | sports_honors_catalogue_column_access |
| 37 | 20261125093551 | sports_inquiry_membership_review |
| 38 | 20261125093725 | sports_rbac_api_contract_alignment |
| 39 | 20261125093740 | sports_facility_booking_and_reporting |
| 40 | 20261125093753 | federation_directory_and_booking_audit |
| 41 | 20261125093837 | sports_public_facility_intake |
| 42 | 20261125093927 | sports_facility_hours_and_blocks |
| 43 | 20261125094128 | sports_hall_of_fame_authenticated_access |
| 44 | 20261125094212 | sports_hall_of_fame_public_authenticated_read |
| 45 | 20261125094246 | sports_hall_of_fame_public_anon_only |
| 46 | 20261125094601 | sports_hall_of_fame_public_tenant_guard |
| 47 | 20261125094832 | sports_security_lint_hardening |
| 48 | 20261125095034 | sports_tenant_role_helper_grant_reconcile |
| 49 | 20261128051545 | sports_member_history_acl_and_private_member_table |

## 3. Eleven repository migrations not recorded live

| Version | File | Purpose / dependency notes | Disposition |
|---|---|---|---|
| 20261119120000 | `20261119120000_sports_tenant_security_alignment.sql` | Defines `private.has_active_tenant_role`, tenant role constraints, immutable tenant triggers, last-owner protection, RLS and policies; also creates/backfills a legacy public private-member table. It overlaps existing live tenant policies and the live legacy sidecar. | **Cannot apply unchanged:** the live `public.sports_member_private` has `phone_encrypted`/ `national_id_encrypted`, not `phone`; `CREATE TABLE IF NOT EXISTS` leaves the live table unchanged, then the migration's INSERT references the missing `phone` column and fails. Extract required deltas only after catalog diff. |
| 20261119150000 | `20261119150000_sports_member_history_hardening.sql` | Depends on helper from 19120000 and `sports_member_history`; policy/grant hardening and indexes. | **Blocked by 19120000 review.** |
| 20261119180000 | `20261119180000_010_volleyball_operational_module.sql` | Creates volleyball teams, rosters, competitions, matches, officials, sets, result audit, RPCs and RLS. | **Required for volleyball, but not safe until replayed.** Live `sports_volleyball_*` relations and private helper are absent. |
| 20261119200000 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` | Depends on 19120000/19150000/19180000; hardens grants, audit and append-only history. | **Blocked by all prior dependency checks.** |
| 20261128110000 | `20261128110000_member_history_acl_and_encrypted_private_sidecar.sql` | Creates private encrypted sidecar, helper, member history hardening, triggers; explicitly preserves legacy public table and does not backfill. | **Potential forward migration after compatibility review and isolated replay.** |
| 20261128133000 | `20261128133000_member_private_authenticated_write_rpc.sql` | Depends on private sidecar/helper and member table; authenticated tenant-bound envelope read/write RPCs. | **Blocked until 28110000 passes.** |
| 20261128150000 | `20261128150000_member_private_service_role_minimal_acl.sql` | Reduces service_role to member directory identifiers and revokes direct private/history access. | **High-priority security delta; blocked until route inventory and replay pass.** |
| 20261128170000 | `20261128170000_specialist_profile_audit_private_redaction.sql` | Replaces specialist audit trigger function to redact phone, birth date and membership number from future history snapshots. | **Source-level ACL dependency fixed:** function now runs as `SECURITY DEFINER` owned by postgres with fixed `pg_catalog` search path, so authenticated profile writes can append redacted history after direct history grants are revoked. Requires isolated trigger/actor-attribution tests; does not clean old snapshots. |
| 20261128183000 | `20261128183000_create_specialist_encrypted_atomic_rpc.sql` | Depends on private helper/sidecar and specialist profile tables; atomic creation with encrypted envelope. | **Blocked until 28110000 and API contract tests pass.** |
| 20261128190000 | `20261128190000_update_specialist_encrypted_atomic_rpc.sql` | Atomic specialist update and encrypted envelope replacement. | **Blocked until 28183000/replay and update-route compatibility pass.** |
| 20261128195000 | `20261128195000_specialist_private_column_acl_hardening.sql` | Restricts athlete-profile column ACL and blocks direct specialist-history access. | **High-priority security delta; blocked until replay and all read paths are verified.** |

## 3.1 Confirmed incompatibility in the older tenant-alignment proposal

The live schema snapshot and source SQL prove that `20261119120000_sports_tenant_security_alignment.sql` is not merely unrecorded; it is incompatible with the current live legacy private-member table if run unchanged:

- The migration contains `CREATE TABLE IF NOT EXISTS public.sports_member_private (... phone text, birth_date date ...)`.
- The live table already exists with columns `id, tenant_id, member_id, birth_date, phone_encrypted, national_id_encrypted, created_at, updated_at`; it has no `phone` column.
- The migration then runs `INSERT INTO public.sports_member_private (member_id, tenant_id, phone, birth_date) SELECT ...`.
- Because the existing table is not altered by `CREATE TABLE IF NOT EXISTS`, that INSERT references a missing column and will fail.

Therefore 19120000 must not be replayed unchanged on the current live schema or a faithful live-schema fixture. Its required shared helper, tenant-policy and trigger changes must be extracted into a new minimal forward migration that does not recreate/backfill the incompatible legacy sidecar.

The volleyball migration 19180000 calls `private.has_active_tenant_role` in its RLS policies and therefore depends on a safe shared helper definition. The helper is absent from the live DB. Do not run the volleyball migration until the helper and the rest of its dependencies are introduced in a tested forward-only sequence.

### Service-role route compatibility note

The current source routes were re-read:
- `app/api/sports/member-accounts/route.ts` uses the admin client for `sports_members.select("id")`; the wider member directory read uses the authenticated tenant context.
- `app/api/sports/member-accounts/provision/route.ts` uses the admin client for `sports_members.select("id,full_name")`.

This matches the narrow `service_role` member projection proposed in 28150000 (`id, tenant_id, full_name`) for these two routes. It does not replace a full inventory of scripts, external clients, integrations, or other service-role consumers.

### Specialist audit-trigger privilege dependency

The historical trigger function created by `20261122121506_specialist_audit_after_write.sql` was an invoker-context PL/pgSQL function that inserts into `public.sports_specialist_profile_history`. The privacy chain later revokes direct history-table privileges from authenticated callers (`20261128110000` and `20261128195000`) while retaining authenticated column-level writes on `sports_athlete_profiles`. Without a definer boundary, a direct authenticated profile write could therefore fail when its AFTER trigger attempts to insert the audit row.

The source in `20261128170000_specialist_profile_audit_private_redaction.sql` has now been corrected: the trigger function is `SECURITY DEFINER`, owned by `postgres`, uses fixed `search_path = pg_catalog`, keeps all table references schema-qualified, and removes `phone`, `birth_date` and `membership_number` from future audit JSON while recording metadata-only markers. `auth.uid()` remains the actor source, while the function's owner privileges permit the trigger-only history insert. This is a source correction in PR37 only; it has not been run against PostgreSQL. Isolated SQL tests must verify (1) an authenticated profile write succeeds and emits a history row with phone, birth date and membership number redacted, plus the correct actor, and (2) that caller still cannot directly read or insert into specialist history.

## 4. Recovered live migration source: 20261128051545

The live ledger contains:
- version: `20261128051545`
- name: `sports_member_history_acl_and_private_member_table`

The source file was absent from the audited PR37 branch, the historical recovery branch and the GitHub commit-path lookup. It was then recovered from the PostgreSQL log entry at **2026-11-28 05:15:45.255 UTC**, emitted by the Supabase management API. The extracted SQL body matches the live catalog effects observed for the history ACL and `public.sports_member_private` table. The exact SQL body has been restored as:

`supabase/migrations/20261128051545_sports_member_history_acl_and_private_member_table.sql`

The log entry also records the migration name and timestamped version in the same transaction. The restored file was then compared byte-for-byte with the `statements` array stored in `supabase_migrations.schema_migrations`: **3047 bytes on both sides, exact equality confirmed**. This is direct source-provenance verification, not a schema-based reconstruction. The file was restored to Git only; no live SQL was run.

### Live effects observed (catalog evidence, not source provenance)

- `public.sports_member_private` exists with `id`, `tenant_id`, `member_id`, `birth_date`, `phone_encrypted`, `national_id_encrypted`, `created_at`, `updated_at`.
- It has a unique key on `(tenant_id, member_id)` and a composite FK to `sports_members(id, tenant_id)`.
- `public.sports_member_history` exists with `tenant_id`, `member_id`, `changed_by`, `change_type`, `old_data`, `new_data`, and tenant/member FKs.
- `private.sports_member_private` does not exist.
- `private.has_active_tenant_role(uuid,text[])` does not exist.
- The current live member table still contains `phone` and `birth_date`; athlete profile table also contains `phone` and `birth_date`.
- The current live specialist audit trigger runs on athlete-profile insert/update; its current function definition must be compared with 28170000 before use.
- Live `service_role` has broad table privileges on `sports_members`, `sports_member_history`, `sports_member_private`, `sports_athlete_profiles`, and `sports_specialist_profile_history`.

### Consequence

The 28110000–28195000 chain is **not applied live**. The new encrypted API depends on a private-schema sidecar and RPCs that are absent. Do not enable those API routes against the live DB until the forward chain is safely applied and its secrets are installed in the correct server runtime.

The existing public legacy table is not the same object as the new encrypted sidecar. Do not drop, move, rename, truncate, or bulk-rewrite it as part of an automatic repair.

## 5. Sensitive-data risk and service-role boundary

The live catalog currently shows:
- `sports_members.phone` and `sports_members.birth_date` still exist.
- `sports_athlete_profiles.phone` and `sports_athlete_profiles.birth_date` still exist.
- `public.sports_member_private.birth_date` remains a date column; phone and national ID are represented as encrypted bytea columns in this table.
- Direct SELECT for anon is false on the reviewed member/profile/history tables, but authenticated/service_role grants must be evaluated together with RLS and column-level grants.
- RLS does not constrain `service_role` bypass behavior; the broad service_role grants are a real least-privilege gap.
- The current API source review found specific admin-client uses in account provisioning; 28150000 proposes a narrow member directory read contract, but that contract must be tested against every service-role route before any grant change.

No plaintext value was selected or returned by this audit.

## 6. Safe forward-only work sequence

### Gate A — recover and freeze provenance
1. **Completed:** obtain the exact 51545 source from the PostgreSQL log entry, restore the timestamped SQL file to Git, and record its provenance.
2. Preserve every historical migration byte-for-byte. Do not rename old timestamps or edit ledger rows.
3. Freeze a fresh read-only snapshot of all 49 live ledger rows and all relevant catalog objects.

### Gate B — isolated PostgreSQL 17 replay
1. Build a disposable local PostgreSQL 17 instance; do not create a paid Supabase branch without separate cost approval.
2. Replay the 49 recorded source migrations in exact version order, including the already documented history bridge fixture only in test setup (never as a production migration).
3. Replay the restored 51545 SQL as the exact historical migration after the previously documented history-bridge fixture needed to model the unrecorded tenant_id schema precondition. Keep that bridge test-only; do not replace the recovered 51545 source with a schema-effects fixture.
4. Replay candidate migrations in dependency order only after checking their preconditions.
5. Run SQL assertions for tables, columns, constraints, indexes, triggers, functions, ownership, search_path, grants, RLS, Storage policies and tenant isolation.
6. Compare the replay catalog with the fresh live snapshot; record every difference as matched, missing, extra or divergent.

### Gate C — produce minimal forward migrations
1. Do not apply the 19120000–19200000 historical proposals wholesale. Identify which policies, constraints and indexes are still missing from live and prepare minimal additive changes.
2. Replay 19180000 volleyball module independently after its required shared tenant helper/relations are modelled. Add no live objects until the complete module tests pass.
3. Review the 28110000–28195000 chain as a separate privacy hardening set. Validate trigger ordering, role grants, PostgREST RPC signatures, service-role route compatibility, encrypted envelope checks and rollback/forward-fix.
4. Add a separate, explicitly named data cutover migration only after a complete inventory of legacy plaintext and encrypted data, backup restore proof, dual-read/write plan, and idempotent row-count/checksum verification.
5. Keep legacy columns/tables until all old clients and scripts are retired and rollback criteria are met.

### Gate D — release
- CI must run actual steps and produce logs.
- PostgreSQL 17 replay and SQL integration must pass.
- Two-tenant role-negative tests must pass.
- Restore must be demonstrated.
- Only then prepare a precise live migration bundle and request approval for that exact bundle.

## 7. Explicit non-actions in this pass

- No `apply_migration` or write SQL was run.
- No DDL, DML, GRANT, REVOKE, policy, or migration-ledger mutation was performed.
- No Supabase branch/project was created.
- No secret or Netlify setting was changed.
- No PR was merged and no deployment was triggered.

## 8. Current gate result

| Gate | Result |
|---|---|
| 49 live ledger rows read | PASS |
| 60 repository migration files counted | PASS |
| 11 missing repository versions enumerated | PASS |
| 51545 source recovered, restored, and byte-compared with live ledger statements | PASS |
| Relevant live table/column/constraint/trigger/ACL snapshot | PASS |
| Exact source of 51545 recovered and restored | PASS |
| Disposable PostgreSQL 17 replay | **NOT RUN** — no isolated DB runtime available in this environment |
| Candidate migration replay | **NOT RUN** |
| Production reconciliation | **NOT APPROVED / NOT PERFORMED** |

**Release decision: BLOCKED. Preserve live data and continue with isolated replay preparation.**


## 9. Live catalog refresh — 2026-11-28 (read-only)

A fresh read-only Supabase catalog inspection was performed after the assignment-authorization integration review.

- Migration ledger returned **49 recorded versions**, ending at `20261128051545`; no additional migration was recorded by this refresh.
- The live `public` schema contains the core sports tables `sports_tenants`, `sports_tenant_memberships`, `sports_members`, `sports_events`, and `sports_results`, plus the other previously inventoried sports tables.
- A targeted catalog query for public table names containing `assign` or `volleyball` returned **zero rows**.
- A second targeted query for all public base tables beginning `sports_` confirmed there are no `sports_team_assignments`, `sports_competition_assignments`, or `sports_volleyball_*` relations in the live schema.
- This is consistent with the 49-entry ledger and confirms that the historical volleyball migration is not represented as an applied schema in the current catalog snapshot.

### Consequence for assignment schema design

Do not create assignment tables with foreign keys to volleyball team/competition/match tables before those resource tables have a reconciled, approved, and replay-tested forward migration. The generic assignment design must be sequenced after the resource schema, or introduced together in one isolated, dependency-ordered migration set.

The live catalog refresh was read-only. No table, policy, grant, function, row, or migration-ledger entry was created or changed.
