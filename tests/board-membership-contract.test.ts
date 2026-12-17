import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261217160000_sports_board_membership_terms.sql", import.meta.url), "utf8");
const termsRoute = readFileSync(new URL("../app/api/sports/board/route.ts", import.meta.url), "utf8");
const positionsRoute = readFileSync(new URL("../app/api/sports/board/positions/route.ts", import.meta.url), "utf8");

test("board records reuse the canonical tenant member registry and preserve term history", () => {
  assert.match(migration, /REFERENCES public\\.sports_members\\(id, tenant_id\\) ON DELETE RESTRICT/);
  assert.match(migration, /position_title_snapshot/);
  assert.match(migration, /start_date date NOT NULL/);
  assert.match(migration, /end_date date/);
  assert.match(migration, /CHECK \\(end_date IS NULL OR end_date >= start_date\\)/);
  assert.doesNotMatch(migration, /ON DELETE CASCADE\\s*,?\\s*CONSTRAINT sports_board_term_member_tenant_fk/);
  assert.doesNotMatch(termsRoute, /\\.delete\\(/);
});

test("board tables enforce tenant-scoped RLS and owner/admin writes", () => {
  assert.match(migration, /ALTER TABLE public\\.sports_board_positions ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /ALTER TABLE public\\.sports_board_positions FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /ALTER TABLE public\\.sports_board_membership_terms ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /ALTER TABLE public\\.sports_board_membership_terms FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /m\\.tenant_id = sports_board_positions\\.tenant_id/);
  assert.match(migration, /m\\.tenant_id = sports_board_membership_terms\\.tenant_id/);
  assert.match(migration, /m\\.role IN \\('owner','admin'\\)/);
  assert.match(termsRoute, /\\.eq\\("tenant_id", result\\.context\\.tenantId\\)/);
  assert.match(positionsRoute, /\\.eq\\("tenant_id", result\\.context\\.tenantId\\)/);
  assert.match(migration, /REVOKE ALL ON TABLE public\\.sports_board_positions FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /REVOKE ALL ON TABLE public\\.sports_board_membership_terms FROM PUBLIC, anon, authenticated/);
});

test("only managers can use board APIs and custom position titles are validated", () => {
  for (const source of [termsRoute, positionsRoute]) {
    assert.match(source, /canManageMemberships\\(context\\.role\\)/);
    assert.match(source, /resolveTenant\\(request\\)/);
  }
  assert.match(positionsRoute, /title\\.length < 2 \\|\\| title\\.length > 100/);
  assert.match(positionsRoute, /is_active/);
});

test("term assignment checks member and position within the active tenant", () => {
  assert.match(termsRoute, /from\\("sports_members"\\)[\\s\\S]*?\\.eq\\("tenant_id", result\\.context\\.tenantId\\)/);
  assert.match(termsRoute, /from\\("sports_board_positions"\\)[\\s\\S]*?\\.eq\\("tenant_id", result\\.context\\.tenantId\\)/);
  assert.match(termsRoute, /position_title_snapshot: position\\.data\\.title/);
  assert.match(termsRoute, /\\.eq\\("status", "active"\\)/);
  assert.match(termsRoute, /error\\.code === "23505"/);
});
