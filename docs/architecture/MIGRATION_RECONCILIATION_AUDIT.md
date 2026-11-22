# Migration Reconciliation Audit

**Document ID:** ILAM-SOS-DB-AUDIT-001  
**Version:** 1.0  
**Status:** READ-ONLY AUDIT — RECONCILIATION OPEN  
**Project:** سامانه مدیریت ورزشی هیئت استان ایلام  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Audit date:** 2026-11-23

---

## 1. Purpose

This document records the observed difference between migration files in the repository and migration versions recorded by the connected Supabase database. It is a read-only audit artifact. It does not apply, repair, mark, revert, or execute any migration.

## 2. Executive finding

- Repository migration directory contains **17 SQL files**.
- The connected database migration history previously returned **11 recorded versions**.
- The repository and database histories have **not been reconciled**.
- The migration sequence cannot safely be inferred from filename prefixes alone.
- No migration was executed as part of this audit.

**Release status: BLOCKED pending reconciliation and an isolated replay.**

## 3. Repository inventory

The following 17 files were observed in the target repository migration directory:

| # | File |
|---:|---|
| 1 | `20260930180707_metatya_initial_schema.sql` |
| 2 | `20261003040647_revoke_rls_auto_enable_execute.sql` |
| 3 | `20261004030939_create_leads_table.sql` |
| 4 | `20261007033631_create_data_bank.sql` |
| 5 | `20261027090025_create_orders_fallback.sql` |
| 6 | `20261029043344_create_private_paid_packs_bucket.sql` |
| 7 | `20261117090249_sports_multitenancy_core.sql` |
| 8 | `20261117090346_sports_foreign_key_indexes.sql` |
| 9 | `20261117120859_007_public_sports_rbac_hardening.sql` |
| 10 | `20261117120934_008_public_sports_rbac_policy_cleanup.sql` |
| 11 | `20261118232655_009_sports_member_history.sql` |
| 12 | `20261119105357_009_sports_member_history_repair.sql` |
| 13 | `20261119120000_sports_tenant_security_alignment.sql` |
| 14 | `20261119150000_sports_member_history_hardening.sql` |
| 15 | `20261119180000_010_volleyball_operational_module.sql` |
| 16 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` |
| 17 | `20261120100000_011_volleyball_federation_operations.sql` |

## 4. Database migration history

The connected database previously returned these 11 rows from `supabase_migrations.schema_migrations`:

| # | Recorded version | Recorded name |
|---:|---|---|
| 1 | `20261023200022` | `analytics_page_daily_views` |
| 2 | `20261023200220` | `001_analytics` |
| 3 | `20261023200702` | `002_members` |
| 4 | `20261023201042` | `003_admins` |
| 5 | `20261024062306` | `004_add_admin_aq4026` |
| 6 | `20261024062328` | `005_submit_membership` |
| 7 | `20261115121323` | `disable_public_shooting_membership_submission` |
| 8 | `20261115121501` | `restrict_analytics_stats_to_admins` |
| 9 | `20261119142838` | `006_sports_multitenancy` |
| 10 | `20261119142842` | `007_sports_tenant_security_alignment` |
| 11 | `20261119142859` | `008_sports_foreign_key_indexes` |

These are the previously observed database rows, not a claim that the repository files with similar numeric labels were applied byte-for-byte. A fresh read-only query is required immediately before any migration planning or execution.

## 5. Confirmed schema observations from prior read-only inspection

The connected database previously exposed eight public tables matching `sports_%`:

- `sports_athlete_profiles`
- `sports_events`
- `sports_member_private`
- `sports_members`
- `sports_results`
- `sports_specialist_profile_history`
- `sports_tenant_memberships`
- `sports_tenants`

The following names were not found in that earlier inspection and must be rechecked before treating any later migration as applied:

- `sports_org_units`
- `sports_staff_profiles`
- `sports_staff_credentials`
- `sports_member_memberships`
- `sports_member_insurance`
- `sports_member_history`

The presence of `sports_specialist_profile_history` does not establish the presence of `sports_member_history`.

The existing function previously verified is:

`private.has_active_tenant_role(p_tenant_id uuid, p_roles text[] DEFAULT NULL)`

Do not create a duplicate authorization helper. Re-verify its definition, ownership, grants, and behavior before relying on it.

## 6. Specific migration risks

### 6.1 Duplicate or repair history migrations

Two repository files use the `009` prefix:

- `20261118232655_009_sports_member_history.sql`
- `20261119105357_009_sports_member_history_repair.sql`

They must be analyzed as an ordered initial migration and repair pair only if their SQL content and the live schema support that interpretation. Do not rename, delete, or mark either as applied merely to make the version list appear consistent.

### 6.2 Timestamp and prefix mismatch

The file `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` is timestamped before `20261120100000_011_volleyball_federation_operations.sql`. This confirms that numeric filename prefixes alone do not define chronological execution order.

### 6.3 Operational module dependencies

The operational module migration introduces multiple domain tables and functions. Before replay:
- enumerate every referenced relation, function, enum, sequence, and extension;
- confirm referenced objects exist at that point in the dependency graph;
- verify tenant-aware foreign keys and RLS policies;
- inspect function security mode, fixed search path, owner, and execute grants;
- test triggers and transactional workflows in isolation.

### 6.4 Private data and grants

The later history/grant migration changes column privileges and audit behavior. Verify the effective privileges for each application role and confirm the frontend/API does not depend on fields whose access is intentionally revoked.

## 7. Security and performance review items

Prior advisor output identified four unindexed foreign keys:

- `public.members.members_reviewed_by_fkey`
- `public.sports_athlete_profiles.sports_athlete_profiles_member_id_tenant_id_fkey`
- `public.sports_athlete_profiles.sports_athlete_profiles_tenant_id_fkey`
- `public.sports_specialist_profile_history.sports_specialist_profile_history_tenant_id_fkey`

Two indexes were reported unused at the advisor observation time:
- `sports_results_event_tenant_idx`
- `sports_tenants_created_by_idx`

Do not drop an index based only on an unused-index advisory. Review query workload, retention period, and expected future usage first.

Previously inspected SECURITY DEFINER functions requiring continued review include:
- `public.get_view_stats(text)`
- `public.is_admin()`
- `public.record_pageview(text)`
- `public.submit_membership(...)`

A SECURITY DEFINER flag alone is not proof of a vulnerability. Review body, owner, grants, search_path, object qualification, and caller authorization together.

## 8. Required reconciliation procedure

### Phase A — fresh read-only snapshot

1. Read all rows in `supabase_migrations.schema_migrations`.
2. Read all migration filenames and exact file contents from the target commit.
3. Snapshot table, column, type, nullability, default, constraint, index, trigger, policy, grant, and function metadata.
4. Record extension and enum dependencies.
5. Record the current repository commit SHA and database observation timestamp.

### Phase B — deterministic comparison

For each repository file, record:
- timestamp/version;
- exact filename;
- SHA-256 of file content;
- objects created or altered;
- dependencies;
- destructive or data-transforming behavior;
- corresponding live migration-history row, if any;
- live schema evidence that its effects are present;
- status: `MATCHED`, `NOT APPLIED`, `PARTIAL`, `DIVERGED`, or `UNKNOWN`.

A matching migration-history version alone is not sufficient evidence that the live schema has not drifted. Conversely, matching objects do not prove that a migration was applied through the migration system.

### Phase C — dependency graph and replay

1. Build a directed dependency graph from actual SQL references.
2. Resolve timestamp/prefix conflicts using dependencies and intended release history.
3. Rehearse the exact sequence in an isolated database.
4. Compare the replayed schema with a fresh live-schema snapshot.
5. Document data backfills, locks, downtime risks, and rollback/forward-fix strategy.

### Phase D — approval and controlled execution

No live write is allowed until:
- the reconciliation matrix is complete;
- the exact migration bundle and target environment are identified;
- replay and regression tests pass;
- rollback/forward-fix steps are documented;
- the user explicitly approves the exact changes.

## 9. Required reconciliation matrix template

| File/version | Content hash | Dependencies | History row | Schema evidence | Result |
|---|---|---|---|---|---|
| Each of 17 repository files | Pending | Pending | Pending | Pending | UNKNOWN until verified |

## 10. Current decision

**Do not execute any repository migration against the connected database at this stage.**

The next safe deliverable is a complete file-by-file reconciliation matrix and isolated replay report. The competition-engine DDL must be based on that verified baseline, not on assumptions about migrations that may or may not have been applied.

---

**Change control:** This audit is read-only. It does not authorize database changes, repository migration edits, or deployment.
