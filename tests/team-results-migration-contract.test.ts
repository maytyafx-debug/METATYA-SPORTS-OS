import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(
  new URL("../supabase/migrations/20261217170000_complete_shared_team_results_foundation.sql", import.meta.url),
  "utf8",
);

test("forward migration reconciles shared team tables and the API roster dependency", () => {
  for (const table of ["sports_teams", "sports_team_assignments", "sports_team_assignment_audit", "sports_team_members", "sports_team_member_audit"]) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS public\\." + table));
  }
  assert.match(migration, /sports_team_members_manager_read/);
  assert.match(migration, /sports_team_members_manager_insert/);
  assert.match(migration, /sports_team_member_audit/);
});

test("team roster and result relationships are tenant-scoped and preserve history", () => {
  assert.match(migration, /FOREIGN KEY \\(team_id, tenant_id\\)[\\s\\S]*?REFERENCES public\\.sports_teams\\(id, tenant_id\\) ON DELETE RESTRICT/);
  assert.match(migration, /FOREIGN KEY \\(member_id, tenant_id\\)[\\s\\S]*?REFERENCES public\\.sports_members\\(id, tenant_id\\) ON DELETE RESTRICT/);
  assert.match(migration, /sports_results_team_tenant_fk[\\s\\S]*?ON DELETE RESTRICT/);
  assert.match(migration, /sports_results_exactly_one_participant_check/);
  assert.match(migration, /ALTER TABLE public\\.sports_results ALTER COLUMN member_id DROP NOT NULL/);
  assert.match(migration, /GRANT SELECT \\(team_id\\), INSERT \\(team_id\\), UPDATE \\(team_id\\)/);
});

test("team membership prevents overlapping active roster intervals and audits changes", () => {
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /overlapping active team membership/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\\.audit_sports_team_member/);
  assert.match(migration, /CREATE TRIGGER sports_team_member_audit/);
});

test("team results require the same configured sport and all team tables enforce RLS", () => {
  assert.match(migration, /guard_sports_result_team_compatibility/);
  assert.match(migration, /v_team_sport IS DISTINCT FROM v_event_sport/);
  for (const table of ["sports_teams", "sports_team_assignments", "sports_team_assignment_audit", "sports_team_members", "sports_team_member_audit"]) {
    assert.match(migration, new RegExp("ALTER TABLE public\\." + table + " FORCE ROW LEVEL SECURITY"));
  }
});

test("migration is additive and does not delete or rewrite existing individual results", () => {
  assert.doesNotMatch(migration, /\\bDROP\\s+TABLE\\b/i);
  assert.doesNotMatch(migration, /\\bDELETE\\s+FROM\\s+public\\.sports_results\\b/i);
  assert.doesNotMatch(migration, /UPDATE\\s+public\\.sports_results\\s+SET\\s+member_id\\s*=\\s*NULL/i);
  assert.match(migration, /Existing rows remain[\\s\\S]*?member_id populated, team_id NULL/);
});
