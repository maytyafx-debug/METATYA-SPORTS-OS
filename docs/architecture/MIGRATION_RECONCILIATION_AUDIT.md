# Migration Reconciliation Audit

**Document ID:** ILAM-SOS-DB-AUDIT-002  
**Version:** 1.1  
**Status:** READ-ONLY AUDIT — RECONCILIATION OPEN  
**Project:** سامانه مدیریت ورزشی هیئت استان ایلام  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Branch inspected:** operational branch (exact ref retained in repository metadata)  
**Audit date:** 2026-11-23

## 1. Executive finding

A fresh read-only inspection confirmed:

- 17 SQL migration files exist in the inspected repository branch.
- 11 migration versions are recorded in the connected database.
- None of the 17 repository filename version prefixes exactly matches a version in the live migration ledger.
- The live public schema contains 11 tables in total, of which 8 are in the `sports_*` family.
- The repository migration history and live schema therefore remain unreconciled.
- No migration was executed and no live database object was changed during this audit.

**Release gate: BLOCKED.** Do not replay the repository migration directory against the connected database as a bundle.

## 2. Live migration ledger

The following 11 versions were returned by the live migration-history query:

| # | Version |
|---:|---|
| 1 | `20261023200022` |
| 2 | `20261023200220` |
| 3 | `20261023200702` |
| 4 | `20261023201042` |
| 5 | `20261024062306` |
| 6 | `20261024062328` |
| 7 | `20261115121323` |
| 8 | `20261115121501` |
| 9 | `20261119142838` |
| 10 | `20261119142842` |
| 11 | `20261119142859` |

No exact version-prefix match was found against the 17 SQL filenames in the inspected branch. Semantic similarity between a live ledger name and a repository filename is not proof of byte-for-byte application.

## 2.1 Repository-wide branch sweep

A read-only sweep inspected the migration directory on all **17 currently visible repository branches**. No filename version prefix in any inspected branch matched any of the 11 live ledger versions. The operational branch contains 17 files; the default branch contains 16. This means the exact source files corresponding to the live ledger were not found in the currently visible branch migration directories.

This does not prove the sources never existed: they may be in another repository, an unavailable historical ref, or an external release artifact. Their provenance must be recovered before migration replay.

## 3. Live schema snapshot

The read-only table inventory returned 11 public tables, including these 8 sports tables:

- `sports_tenants`
- `sports_tenant_memberships`
- `sports_members`
- `sports_events`
- `sports_results`
- `sports_member_private`
- `sports_athlete_profiles`
- `sports_specialist_profile_history`

The following proposed or migration-introduced relations were not found in the public table inventory:

- `sports_org_units`
- `sports_staff_profiles`
- `sports_staff_credentials`
- `sports_member_memberships`
- `sports_member_guardian_consents`
- `sports_training_programs`
- `sports_training_sessions`
- `sports_training_attendance`
- `sports_member_assessments`
- `sports_member_development_plans`
- `sports_facilities`
- `sports_facility_bookings`
- `sports_fee_invoices`
- `sports_fee_payments`
- `sports_member_insurance`
- `sports_tenant_settings`
- `sports_announcements`
- `sports_platform_audit_events`
- `sports_member_history`

The separate table `sports_specialist_profile_history` does not prove the existence of `sports_member_history`.

The nine proposed competition tables and three optional supporting tables were also not found.

## 4. Confirmed key and role facts

The live schema confirms:

- `sports_events` has UNIQUE `(id, tenant_id)`.
- `sports_members` has UNIQUE `(id, tenant_id)`.
- The membership role check permits `owner`, `admin`, `referee`, `coach`, `staff`, and `member`.
- `private.has_active_tenant_role(uuid, text[])` exists and is used by existing tenant policies.
- Existing tenant-aware foreign keys in results and profiles use composite member/event references.

These facts may be reused as the verified parent-key and role baseline. They do not establish that any specific repository migration file was applied.

## 5. RLS and policy observations

RLS is enabled on all 8 live sports tables.

The fresh catalog snapshot showed FORCE RLS:
- enabled on `sports_tenants`, `sports_tenant_memberships`, `sports_members`, `sports_events`, `sports_results`, and `sports_member_private`;
- not enabled on `sports_athlete_profiles` and `sports_specialist_profile_history`.

Existing policies on the main operational tables use the active-tenant role helper. The two tables without FORCE RLS need a documented decision based on owner/service-role access patterns before new access paths are introduced.

The latest security advisor observation reported:
- 2 RLS-enabled public tables without policies (`public.admins` and `public.page_daily_views`);
- 1 SECURITY DEFINER function executable by `anon`;
- 3 SECURITY DEFINER functions executable by `authenticated`;
- leaked-password protection disabled.

The advisor's recorded observation timestamp is 2026-11-22. These findings are review items, not permission to make unapproved changes.

## 6. Function and storage preconditions

Read-only catalog checks found:
- `public.rls_auto_enable()` was not present;
- the private storage bucket `paid-packs` was not present.

Therefore the migration that revokes execution from `public.rls_auto_enable()` has an absent prerequisite in the current snapshot. The storage-bucket migration's intended object was also not found. Neither should be blindly replayed.

The public page-view function remains callable as a SECURITY DEFINER function by `anon` according to the security advisor. Review its authorization, input validation, fixed search path, and rate-limiting strategy before changing it.

## 7. Performance observations

The performance advisor reported 4 foreign keys without covering indexes:

- `public.members.members_reviewed_by_fkey`
- `sports_athlete_profiles_member_id_tenant_id_fkey`
- `sports_athlete_profiles_tenant_id_fkey`
- `sports_specialist_profile_history_tenant_id_fkey`

It also reported 2 unused indexes:
- `sports_results_event_tenant_idx`
- `sports_tenants_created_by_idx`

The catalog confirms that the two reported unused indexes exist. Do not drop them solely because of the advisor finding; review workload and expected access patterns first.

## 8. Repository migration inventory and reconciliation status

The exact per-file inventory, Git blob identifiers, object effects, and evidence statuses are recorded in `MIGRATION_RECONCILIATION_MATRIX.md`.

Important conclusions:
- the core tenant foundation has corresponding live tables and key structures, but its repository version identifiers do not match the live ledger;
- the member-private relation and authorization helper exist, but their exact source migration provenance remains unverified;
- multiple repository migrations target relations that are absent from the live schema;
- one file is intentionally omitted from this domain-focused inventory;
- no file may be marked APPLIED solely because some of its objects exist.

## 9. Required reconciliation workflow

1. Preserve the current live ledger and schema snapshot as the baseline.
2. Obtain the exact original migration bundle associated with the 11 live versions, if available.
3. Compare file hashes and definitions, not just names or timestamps.
4. Build an object-level map for every repository migration: create/alter/drop, policy, grant, function, trigger, index, storage, and data effects.
5. Resolve missing prerequisites and partially present effects.
6. Build the dependency graph from SQL references.
7. Replay only a reviewed migration sequence in a separate disposable database.
8. Compare the replayed schema against the live baseline and document data/locking risks.
9. Obtain explicit approval for a named migration bundle and target before any live write.

## 9.1 Conflict with an older repository reconciliation note

The repository also contains an older `docs/MIGRATION_HISTORY_RECONCILIATION.md` note. It states that 12 versions were applied and that `sports_member_history` existed with tenant-scoped keys on 2026-11-19.

That historical statement conflicts with the current read-only evidence:
- current live ledger: 11 versions, not 12;
- current live public inventory: `sports_member_history` is absent;
- no exact version-prefix source match was found across the 17 visible branch migration directories.

Treat the older note as a historical claim requiring source evidence, not as the current database baseline. It may describe a prior database state or a different observation. The discrepancy must be resolved before replay.

## 10. Current decision

**No migration should be applied to the connected database at this stage.**

The next safe engineering deliverable is an executable migration draft generated from the reconciled baseline, followed by isolated replay and regression tests. This audit is read-only and authorizes no schema write, data write, API change, branch merge, or deployment.
