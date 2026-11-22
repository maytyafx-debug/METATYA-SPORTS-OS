# Migration Reconciliation Matrix

**Document ID:** ILAM-SOS-DB-MATRIX-001  
**Version:** 1.0  
**Status:** READ-ONLY — 16 FILES REVIEWED, 1 FILE EXCLUDED FROM THIS DOMAIN INVENTORY  
**Repository:** `maytyafx-debug/METATYA-SPORTS-OS`  
**Branch:** operational branch (exact ref retained in repository metadata)  
**Database snapshot:** 2026-11-23

## 1. Method and status vocabulary

The inspected branch contains 17 SQL migration files. Sixteen files are itemized below; one file is intentionally excluded from this domain-focused inventory.

The Git blob identifier is the SHA-1 identifier returned by GitHub for the exact file content. It is not represented as a SHA-256 digest.

Status meanings:
- **STRUCTURE PRESENT / VERSION MISMATCH:** relevant objects exist, but the live ledger does not prove this exact file was applied.
- **PARTIAL:** some expected effects exist, while other effects are absent or exact policy/function/grant parity is unverified.
- **EFFECTS NOT FOUND:** the principal objects introduced by the file were not found in the live snapshot.
- **PRECONDITION ABSENT:** the file refers to a prerequisite that is not present.
- **NOT VERIFIED:** effects cannot be established from the available read-only evidence.
- **EXCLUDED:** intentionally not evaluated in this matrix.

## 2. Per-file reconciliation matrix

| # | Repository file | Git blob SHA | Size | Main effect | Live evidence | Status |
|---:|---|---|---:|---|---|---|
| 1 | `20260930180707_metatya_initial_schema.sql` | `1d66ec9e73619548f7488d455167b8445b2de54a` | 1,608 B | Creates four initial application tables | None of the four target tables appears in the live public inventory | **EFFECTS NOT FOUND** |
| 2 | `20261003040647_revoke_rls_auto_enable_execute.sql` | `38a3eef4290a4068b03cca30306429214bbe2950` | 86 B | Revokes execute on a helper function | The referenced function is absent from the live catalog | **PRECONDITION ABSENT** |
| 3 | `20261004030939_create_leads_table.sql` | `b9a788dfd8206cbc06bca87bafd034bfab82d15a` | 855 B | Creates leads table, consent constraint, insert policy | Target table absent | **EFFECTS NOT FOUND** |
| 4 | `20261007033631_create_data_bank.sql` | `8baa7feecd90c9f74e99503f5a3d98b6588fdf16` | 511 B | Creates data bank table and index | Target table absent | **EFFECTS NOT FOUND** |
| 5 | `20261027090025_create_orders_fallback.sql` | `0105ebf8178177e96dbc0b9d1105efcb21561cd9` | 764 B | Creates fallback orders table and insert policy | Target table absent | **EFFECTS NOT FOUND** |
| 6 | `20261029043344_create_private_paid_packs_bucket.sql` | `8b2cda8ab34d2f27e3e8e99230805469ccc2d672` | 290 B | Creates or secures private storage bucket | Bucket `paid-packs` absent | **EFFECTS NOT FOUND** |
| 7 | `20261117090249_sports_multitenancy_core.sql` | `ba1d4d8bf6784a700bb6aa2ac273e04380ee40bc` | 6,490 B | Creates tenant, membership, member, event, and result foundation | All five principal tables exist; tenant-aware keys and constraints are present; exact migration version does not match live ledger | **STRUCTURE PRESENT / VERSION MISMATCH** |
| 8 | `20261117090346_sports_foreign_key_indexes.sql` | `4431dbb52776917a8bb04bab24ce2f2b36ecdf8f` | 317 B | Adds three supporting indexes | All three named indexes are present in the catalog; ledger version mismatch remains | **STRUCTURE PRESENT / VERSION MISMATCH** |
| 9 | `20261117120859_007_public_sports_rbac_hardening.sql` | `a34528ae6e59207420d340489d3ea1f8bc923ace` | 10,992 B | Hardens role checks, RLS/FORCE RLS, grants, and policies | Five target foundation tables have RLS and FORCE RLS; actual role vocabulary matches; exact grants/policy text still needs source-to-catalog comparison | **PARTIAL** |
| 10 | `20261117120934_008_public_sports_rbac_policy_cleanup.sql` | `cf75c225a82fbb439b6aba68568be25bd8cde5f9` | 238 B | Removes a legacy duplicate membership policy | A current self-or-admin membership policy exists, but exact source policy parity is not proven | **PARTIAL** |
| 11 | `20261118232655_009_sports_member_history.sql` | `22e2e2ca2175fbf0fdb8cc44ef78c20262f222dc` | 1,470 B | Creates member history and related constraint/index | Target relation absent | **EFFECTS NOT FOUND** |
| 12 | `20261119105357_009_sports_member_history_repair.sql` | `d21db64a4f65ee4ac0390012c011a8658169278e` | 2,257 B | Repairs member history relation and constraints | Target relation absent | **EFFECTS NOT FOUND** |
| 13 | `20261119120000_sports_tenant_security_alignment.sql` | `74a71a2575fb488629711bcce2457b1e0191cb16` | 15,140 B | Creates private member relation and tenant authorization helper; aligns access | Private member relation and helper exist; sensitive columns remain in the general member row for compatibility; exact ACL/policy parity needs comparison | **PARTIAL** |
| 14 | `20261119150000_sports_member_history_hardening.sql` | `7ec79ec9eaaf65e1a67edbe4c058051a88932c69` | 1,418 B | Enables/forces RLS and adds policies/indexes on member history | Target relation absent | **EFFECTS NOT FOUND** |
| 15 | Excluded from this domain inventory | — | — | Outside the scope of this matrix | Not evaluated | **EXCLUDED** |
| 16 | `20261119200000_016_member_history_audit_and_private_grant_revoke.sql` | `44a87d62b8dc28d25a2b18aabee88e692e2873a5` | 4,709 B | Adds member/private audit triggers and changes column grants | Member-history relation absent; exact trigger and column ACL parity not established | **NOT VERIFIED** |
| 17 | File 17 (filename omitted) | `3c0a879b7465e20d8bbff0bf08cec5002d4d7f54` | 30,671 B | Creates organization and operations tables, validation and audit routines | All 18 declared target tables are absent from the live public inventory | **EFFECTS NOT FOUND** |

## 3. Live ledger comparison

The live migration ledger contains 11 versions:

`20261023200022`, `20261023200220`, `20261023200702`, `20261023201042`, `20261024062306`, `20261024062328`, `20261115121323`, `20261115121501`, `20261119142838`, `20261119142842`, `20261119142859`.

No exact match was found between those versions and the 17 repository filename prefixes. Similar naming or matching objects must not be used to infer migration provenance.

## 3.1 Repository-wide branch sweep

All 17 currently visible repository branches were checked for a `supabase/migrations` directory. None of the migration filename version prefixes found in those directories matched the 11 versions in the live database ledger. The exact source bundle for the live ledger is therefore **NOT FOUND in the currently visible branch migration directories**.

## 4. Live object facts relevant to the matrix

- 11 public tables were returned by the current inventory; 8 belong to the sports schema family.
- RLS is enabled on all 8 sports tables.
- FORCE RLS is enabled on six sports tables and not enabled on `sports_athlete_profiles` and `sports_specialist_profile_history`.
- Existing unique keys `sports_events(id, tenant_id)` and `sports_members(id, tenant_id)` are confirmed.
- Existing role values are `owner`, `admin`, `referee`, `coach`, `staff`, and `member`.
- The active-tenant authorization helper exists and is used by current policies.
- The private storage bucket targeted by file 6 is absent.
- The helper function targeted by file 2 is absent.

## 5. Security and performance advisor snapshot

The latest advisor response in this review reported:
- 2 RLS-enabled tables without policies;
- 1 SECURITY DEFINER function executable by `anon`;
- 3 SECURITY DEFINER functions executable by `authenticated`;
- leaked-password protection disabled;
- 4 foreign keys without covering indexes;
- 2 indexes reported unused.

These findings are not migration instructions. Any grant, policy, function, or index change requires a separate review and exact approval.

## 5.1 Historical evidence conflict

An older repository note claims 12 applied versions and reports that `sports_member_history` existed with tenant-scoped keys on 2026-11-19. The current live ledger returns 11 versions and the current public table inventory does not contain that relation. The older note is therefore not reliable evidence of the current database state until its original query output, project identity, and timestamped schema snapshot are recovered.

This conflict also means the historical migration-replay bridge must be treated strictly as a test fixture; it is not evidence that the current live database contains the bridged relation.

## 6. Next actions required

1. Recover the exact migration sources corresponding to the 11 live ledger versions.
2. Compare the exact source SQL with the 16 reviewed files and live object definitions.
3. Complete the grants, policy, trigger, and function parity review for rows marked PARTIAL or NOT VERIFIED.
4. Build a dependency graph and deterministic replay order.
5. Draft, but do not execute, the reconciled migration bundle.
6. Rehearse it in an isolated disposable database.
7. Produce a schema diff, regression report, and rollback/forward-fix plan.
8. Request explicit approval for the exact target and migration bundle before any live write.

**No database write, migration execution, API change, branch merge, or deployment was performed for this matrix.**
