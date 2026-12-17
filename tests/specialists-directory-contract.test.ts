import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../app/admin/specialists/page.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/sports/specialists/route.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261122121039_specialist_information_banks.sql", import.meta.url), "utf8");
const grantFix = readFileSync(new URL("../supabase/migrations/20261217130000_fix_specialist_create_member_column_grants.sql", import.meta.url), "utf8");

test("new specialist records begin pending review instead of becoming active automatically", () => {
  assert.match(page, /useState\("pending"\)/);
  assert.match(page, /setStatus\("pending"\)/);
  assert.match(api, /typeof input\.status === "string" \? input\.status : "pending"/);
});

test("specialist API remains tenant-scoped and limits management to owners and admins", () => {
  assert.match(api, /resolveTenant\(request\)/);
  assert.match(api, /role === "owner" \|\| role === "admin"/);
  assert.match(api, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(api, /create_sports_specialist/);
});

test("specialist records retain audit history and cannot be hard-deleted through table grants", () => {
  assert.match(migration, /sports_specialist_profile_history/);
  assert.match(migration, /sports_specialist_profile_audit/);
  assert.match(migration, /on delete restrict/i);
});

test("specialist creation uses only columns granted to authenticated managers", () => {
  assert.match(grantFix, /insert into public\\.sports_members \\(tenant_id, full_name, sport_type\\)/i);
  assert.doesNotMatch(grantFix, /insert into public\\.sports_members \\(tenant_id, full_name, phone, sport_type\\)/i);
  assert.match(grantFix, /security invoker/i);
  assert.match(grantFix, /tm\\.role in \\('owner','admin'\\)/);
  assert.match(grantFix, /grant execute on function public\\.create_sports_specialist/);
});
